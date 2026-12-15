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

test("learning plans: steps grouped per test, progress, next step, test day; steps not repeated under 'Wenn du Lust hast'", async () => {
  const { studyPlans, stepLabel, planKidDay } = await import("../apps/web/lib/live/kid-plan.ts");
  const s = (id: string, title: string, dueOn: string, done = false) => ({ id, title, dueOn, done, seriesId: null, planEventId: "ex1", subject: "Mathematik" });
  const tasks = [s("1", "Mathematik-Arbeit: Stoff sammeln: Was kommt dran?", "2026-12-05", true), s("2", "Mathematik-Arbeit: Üben", "2026-12-06"),
    s("3", "Mathematik-Arbeit: Üben Teil 2", "2026-12-07"), s("4", "Mathematik-Arbeit: Probetest und Lücken schließen", "2026-12-08"),
    { id: "5", title: "Englisch: Vokabeln", dueOn: "2026-12-07", done: false, seriesId: null, planEventId: null }];
  const [p] = studyPlans(tasks, "2026-12-05");
  assert.equal(p.testDay, "2026-12-09"); assert.equal(p.done, 1); assert.equal(p.steps.length, 4);
  assert.equal(stepLabel(p.next!.title), "Üben");
  assert.equal(stepLabel("Mathematik-Arbeit: Stoff sammeln: Was kommt dran?"), "Stoff sammeln: Was kommt dran?");
  assert.deepEqual(planKidDay(tasks, "2026-12-05").ahead.map(t => t.id), ["5"]);
  assert.deepEqual(studyPlans(tasks, "2026-12-10"), [], "past tests disappear");
});

test("school vs. missions: school sources, subjects and school words are school; routines are missions", async () => {
  const { isSchool } = await import("../apps/web/lib/live/kid-plan.ts");
  const b = { id: "x", dueOn: null, done: false, seriesId: null };
  assert.equal(isSchool({ ...b, title: "Vokabeln Unit 3", source: "beste_schule" }), true);
  assert.equal(isSchool({ ...b, title: "Mathe S. 34 Nr. 2", source: "child" }), true);
  assert.equal(isSchool({ ...b, title: "Infos sammeln", parentTaskId: "p" }), true);
  assert.equal(isSchool({ ...b, title: "Ranzen packen", seriesId: "s", source: "manual" }), false);
  assert.equal(isSchool({ ...b, title: "Zimmer aufräumen", source: "manual" }), false);
});

test("missed routine copies are not carried over to the next day; homework stays until done", () => {
  const T = (id: string, dueOn: string, x: object = {}) => ({ id, title: id, dueOn, done: false, seriesId: null, ...x });
  const plan = planKidDay([
    T("stretch-yesterday", "2026-12-06", { seriesId: "s", recurrence: "daily" }),
    T("stretch-today", "2026-12-07", { seriesId: "s", recurrence: "daily" }),
    T("hw-yesterday", "2026-12-06", { source: "beste_schule" })
  ], "2026-12-07");
  assert.deepEqual(plan.today.map(t => t.id).sort(), ["hw-yesterday", "stretch-today"]);
});

test("repeating school tasks: only their own day, last in the list, once on the Schule page", async () => {
  const { planKidDay, schoolList } = await import("../apps/web/lib/live/kid-plan.ts");
  const today = "2026-12-06";
  const t = (id: string, dueOn: string, extra = {}) => ({ id, title: id === "hw" ? "Mathe S. 12" : "Englisch lernen", dueOn, done: false, seriesId: id === "hw" ? null : "s1", kind: "school", ...extra });
  const tasks = [t("e1", "2026-12-04"), t("e2", "2026-12-05"), t("e3", today), t("e4", "2026-12-07"), t("hw", "2026-12-08")];
  const plan = planKidDay(tasks, today);
  assert.deepEqual(plan.today.map(x => x.id), ["e3"], "missed copies of a daily school task are not carried over");
  const withHw = planKidDay([...tasks, { ...t("hw", today), id: "hw2" }], today);
  assert.deepEqual(withHw.today.map(x => x.id), ["hw2", "e3"], "homework first, daily task last");
  assert.deepEqual(schoolList(tasks, today).map(x => x.id), ["hw", "e3"], "series shown once, after homework");
});

test("the day count is only today's own tasks: overdue is listed but not counted, yesterday's ticks don't count", () => {
  const p = planKidDay([T("Mathe", TODAY), T("Lesen", TODAY, true), T("Alt", "2026-12-05"), T("Gestern", "2026-12-06", true), T("Plank", TODAY, false, "s1")], TODAY);
  assert.deepEqual([p.doneCount, p.total, p.open], [1, 3, 2]);
  assert.deepEqual(p.late.map(t => t.id), ["Alt"]);
  assert.deepEqual(p.today.map(t => t.id), ["Alt", "Mathe", "Plank"]);
});
