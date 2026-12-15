import test from "node:test";
import assert from "node:assert/strict";
import { childProjects, projectKind, suggestSteps } from "../apps/web/lib/live/projects.ts";

const T = (id: string, title: string, dueOn: string | null, extra: object = {}) => ({ id, title, dueOn, done: false, seriesId: null, ...extra });
const TODAY = "2026-12-05";

test("detects projects by word or by a far deadline, never steps/series/learning plans", () => {
  assert.equal(projectKind(T("1", "Geschichte: Referat über die Römer", "2026-12-08"), TODAY), "referat");
  assert.equal(projectKind(T("2", "Deutsch: Lesetagebuch abgeben", "2026-12-20"), TODAY), "lesen");
  assert.equal(projectKind(T("3", "Bio: Plakat Igel", null), TODAY), "plakat");
  assert.equal(projectKind(T("4", "Mathe S. 34", "2026-12-14"), TODAY), "projekt", "a week or more away");
  assert.equal(projectKind(T("5", "Mathe S. 35", "2026-12-08"), TODAY), null);
  assert.equal(projectKind(T("6", "Referat", "2026-12-20", { parentTaskId: "x" }), TODAY), null);
  assert.equal(projectKind(T("7", "Mathematik-Arbeit: Üben", "2026-12-07", { planEventId: "e" }), TODAY), null);
});

test("steps spread from today to the day before the deadline", () => {
  const s = suggestSteps("plakat", TODAY, "2026-12-13");
  assert.deepEqual(s.map(x => x.dueOn), ["2026-12-06", "2026-12-08", "2026-12-10", "2026-12-12"]);
  const tight = suggestSteps("referat", TODAY, "2026-12-07");
  assert.ok(tight.every(x => x.dueOn >= TODAY && x.dueOn <= "2026-12-06"), "compressed, never on or after the deadline");
});

test("planned projects show progress and next step; detected ones wait for planning", () => {
  const tasks = [T("p", "Referat Römer", "2026-12-18"), T("s1", "Infos sammeln", "2026-12-06", { parentTaskId: "p", done: true }),
    T("s2", "Vortrag üben", "2026-12-16", { parentTaskId: "p" }), T("q", "Plakat Igel", "2026-12-10")];
  const { planned, toPlan } = childProjects(tasks, TODAY);
  assert.equal(planned.length, 1); assert.equal(planned[0].done, 1); assert.equal(planned[0].next?.id, "s2");
  assert.deepEqual(toPlan.map(p => p.project.id), ["q"]);
});
