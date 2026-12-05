import test from "node:test";
import assert from "node:assert/strict";
import { planKidDay } from "../apps/web/lib/live/kid-plan.ts";

const T = (id: string, dueOn: string | null, done = false, seriesId: string | null = null) => ({ id, title: id, dueOn, done, seriesId });
const TODAY = "2026-12-07";

test("today shows only what is due today or overdue; tomorrow's tasks and routines stay hidden", () => {
  const p = planKidDay([T("Mathe", TODAY), T("Alt", "2026-12-05"), T("Ranzen packen", "2026-12-08", false, "s1"), T("Englisch", "2026-12-09"), T("Lesen", null)], TODAY);
  assert.deepEqual(p.today.map(t => t.id), ["Alt", "Mathe"]);
  assert.equal(p.allDone, false);
});

test("when today is done: work ahead without repeating routines; undated tasks last", () => {
  const p = planKidDay([T("Mathe", TODAY, true), T("Ranzen packen", "2026-12-08", false, "s1"), T("Englisch", "2026-12-09"), T("Referat", "2026-12-08"), T("Lesen", null)], TODAY);
  assert.equal(p.allDone, true);
  assert.deepEqual(p.ahead.map(t => t.id), ["Referat", "Englisch", "Lesen"]);
  assert.deepEqual([p.doneCount, p.total], [1, 1]);
});

test("done tasks go to the folded list, newest first, only the last week", () => {
  const p = planKidDay([T("A", TODAY, true), T("B", "2026-12-03", true), T("C", "2026-11-20", true), T("D", null, true)], TODAY);
  assert.deepEqual(p.done.map(t => t.id), ["A", "B", "D"]);
});
