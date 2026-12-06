import { test } from "node:test";
import assert from "node:assert/strict";
import {
  METHODS, classify, recommend, checkSum, parseFraction, parseSum, add, similarSum, fractionHints,
  newJourney, reduce, activeMinutes, doneSteps, proposeReview, dedupe, planProjectBackwards,
  buildMoewenLink, parseMoewenFragment, returnUrl, lessonFor, isValidReturn, materialStatus, passageFit, copiedShare,
  type TaskType,
} from "../packages/planning/src/learning/index.ts";

const ctx = { today: "2026-12-06" };

test("routing: all 14 task types plus unknown, by learning goal (synthetic tasks)", () => {
  const cases: [string, string | null, TaskType][] = [
    ["Englisch: Vokabeln Unit 3 lernen", "Englisch", "vocabulary"],
    ["Deutsch: Gedicht auswendig lernen", "Deutsch", "poem"],
    ["Sachtext Vulkane lesen S. 50", "Deutsch", "nonfiction"],
    ["Diktat üben", "Deutsch", "dictation"],
    ["Mathe: Brüche addieren S. 34", "Mathematik", "math"],
    ["Physik: Formeln lernen", "Physik", "formulas"],
    ["Geschichte: Römer Kapitel 3", "Geschichte", "history"],
    ["Bio: Verdauung", "Biologie", "biology"],
    ["Referat Vulkane vorbereiten", null, "presentation"],
    ["Deutsch: Aufsatz schreiben", "Deutsch", "essay"],
    ["Geographie-Test lernen", "Geographie", "exam"],
    ["Lesetagebuch-Projekt", null, "project"],
    ["Ich kann nicht anfangen, keine Lust", null, "start-trouble"],
    ["Kann mich nicht konzentrieren", null, "focus-trouble"],
    ["Turnbeutel mitnehmen", null, "unknown"],
  ];
  for (const [title, subject, type] of cases) assert.equal(classify({ title, subject }), type, title);
});

test("recommendation: deterministic, released only, reason given; routines and unknown tasks get no learning path", () => {
  const t = { title: "Geschichte: Römer Kapitel 3", subject: "Geschichte", details: "Die Römer bauten Straßen …" };
  assert.deepEqual(recommend(t, ctx), recommend(t, ctx), "same input, same suggestion");
  for (const title of ["Gedicht auswendig lernen", "Vokabeln lernen", "Aufsatz schreiben", "Diktat üben", "Klassenarbeit Mathe"]) {
    const r = recommend({ title }, ctx);
    if (r.primary) assert.equal(METHODS[r.primary].status, "released", `${title}: ${r.primary}`);
    if (r.secondary) assert.equal(METHODS[r.secondary].status, "released");
    assert.ok(r.reason.length > 10);
  }
  assert.equal(recommend({ title: "Gedicht auswendig lernen" }, ctx).primary, "chain", "chain released 6.12.2026 (editorial release by Katharina)");
  assert.equal(recommend({ title: "Plank", isRoutine: true }, ctx).primary, null);
  assert.equal(recommend({ title: "Turnbeutel mitnehmen" }, ctx).primary, null);
  for (const m of Object.values(METHODS)) if (m.status === "research-only") assert.equal(m.steps.length, 0, `${m.id}: no invented steps`);
});

test("special routes: fractions, English vocabulary → Möwenflug cards, English test → lighthouse; deadline warnings", () => {
  assert.equal(recommend({ title: "Mathe: Brüche addieren", subject: "Mathematik" }, ctx).special, "fractions");
  assert.equal(recommend({ title: "Englisch: Vokabeln Unit 1 lernen" }, ctx).special, "moewenflug-flashcards");
  assert.equal(recommend({ title: "Englisch-Test: Unit 1", isExamStep: true }, ctx).special, "moewenflug-lighthouse");
  assert.equal(recommend({ title: "Französisch Vokabeln" }, ctx).special, null, "only English goes to Möwenflug");
  assert.ok(recommend({ title: "Sachtext lesen", dueOn: "2026-12-04" }, ctx).warnings.some(w => w.includes("Frist")));
  assert.ok(recommend({ title: "Referat Vulkane" }, { today: ctx.today, freeMinutesToday: 5 }).warnings.length > 0);
  assert.ok(recommend({ title: "Sachtext lesen" }, ctx).missing.length === 1, "asks once for the text");
});

test("fractions: checked by subject logic; the classic mistake gets its own hint; similar tasks are reproducible", () => {
  const sum = parseSum("1/2 + 1/3")!;
  assert.deepEqual(add(sum), { n: 5, d: 6 });
  assert.deepEqual(checkSum(sum, "5/6"), { kind: "correct", simplified: true });
  assert.deepEqual(checkSum(sum, "10/12"), { kind: "correct", simplified: false });
  assert.deepEqual(checkSum(sum, "2/5"), { kind: "added-both" });
  assert.deepEqual(checkSum(sum, "4/6"), { kind: "common-denominator" });
  assert.deepEqual(checkSum(sum, "abc"), { kind: "unreadable" });
  assert.deepEqual(parseFraction("1 1/2"), { n: 3, d: 2 });
  assert.equal(parseFraction("1/0"), null);
  assert.deepEqual(similarSum(7), similarSum(7));
  const x = similarSum(42); assert.notEqual(x.a.d, x.b.d);
  assert.equal(fractionHints(sum).length, 3);
  assert.ok(!fractionHints(sum).some(h => h.includes("5/6")), "hints never give the final answer");
});

test("journey: next/skip/back/pause/resume; skipped steps never count; wall-clock time survives a reload", () => {
  let j = newJourney("j1", "t1", "worked-example", ["a", "b", "c"], null, 0);
  j = reduce(j, { t: "start", now: 1000 });
  j = reduce(j, { t: "next", now: 61_000 });
  j = reduce(j, { t: "pause", now: 121_000 });
  const saved = JSON.parse(JSON.stringify(j));                 // reload
  assert.equal(activeMinutes(saved, 10_000_000), 2, "no time counted while paused");
  j = reduce(saved, { t: "resume", now: 200_000 });
  j = reduce(j, { t: "skip", now: 260_000 });
  j = reduce(j, { t: "checked", correct: true, now: 261_000 });
  j = reduce(j, { t: "self", when: "after", value: "sure", now: 262_000 });
  j = reduce(j, { t: "complete", now: 262_000 });
  assert.equal(doneSteps(j), 1, "skipped step does not count");
  assert.deepEqual(j.checked, { correct: 1, total: 1 });
  assert.equal(j.selfAfter, "sure");
  assert.equal(reduce(j, { t: "next", now: 1 }), j, "completed journeys are final");
});

test("reviews: 1/3/7 heuristic, shorter after mistakes, never on or after the test day, busy days skipped, deduped", () => {
  const base = { childId: "c", topic: "Brüche", today: "2026-12-06" };
  assert.equal(proposeReview({ ...base, result: "right", round: 1 })!.day, "2026-12-09");
  assert.equal(proposeReview({ ...base, result: "wrong", round: 2 })!.day, "2026-12-07");
  assert.equal(proposeReview({ ...base, result: "right", round: 2, testDay: "2026-12-09" })!.day, "2026-12-08", "day before the test");
  assert.equal(proposeReview({ ...base, result: "right", round: 0, testDay: "2026-12-06" }), null, "test is today: nothing");
  assert.equal(proposeReview({ ...base, result: "wrong", round: 0, busyDays: ["2026-12-07"] })!.day, "2026-12-08");
  const p = proposeReview({ ...base, result: "right", round: 0 })!;
  assert.equal(dedupe([p, { ...p }, proposeReview({ ...base, result: "right", round: 0 })!]).length, 1);
});

test("project plan: backwards with a buffer day, never after the deadline, warns when tight", () => {
  const r = planProjectBackwards(["Thema eingrenzen", "Recherchieren", "Mindmap", "Stichwortkarten", "Probe"], "2026-12-06", "2026-12-13");
  assert.ok(r.plan.every(p => p.day >= "2026-12-06" && p.day <= "2026-12-11"), JSON.stringify(r.plan));
  assert.equal(r.warning, null);
  assert.ok(planProjectBackwards(["a", "b"], "2026-12-06", "2026-12-07").warning);
});

test("Möwenflug link contract: lessons only by explicit id, strict return routes, no foreign targets", () => {
  const base = "https://eternity03238-commits.github.io/Englisch-_5thclass/";
  const id = "2d43a6b4-680a-4a7b-8e6d-7f7c626bbcfa";
  const link = buildMoewenLink(base, "flashcards", lessonFor("Englisch: Vokabeln Unit 1 lernen"), `/explore/schule?aufgabe=${id}`)!;
  assert.equal(link, `${base}#familyos-v1?mode=flashcards&lesson=u1&return=%2Fexplore%2Fschule%3Faufgabe%3D${id}`);
  assert.deepEqual(parseMoewenFragment(new URL(link).hash), { mode: "flashcards", lesson: "u1", returnRoute: `/explore/schule?aufgabe=${id}` });
  assert.equal(lessonFor("Vokabeln Seite 12"), null, "unknown topic → selection");
  assert.equal(parseMoewenFragment("#familyos-v1?mode=flashcards&lesson=gibtsnicht&return=/explore")!.lesson, null, "stale id → selection");
  assert.equal(parseMoewenFragment("#familyos-v2?mode=flashcards"), null, "unknown version → normal start");
  assert.equal(parseMoewenFragment("#familyos-v1?mode=delete"), null);
  assert.equal(parseMoewenFragment("#familyos-v1?mode=lighthouse&evil=1"), null, "unknown keys rejected");
  for (const bad of ["https://evil.example/explore", "//evil.example", "javascript:alert(1)", "/explore/../command", "/explore?aufgabe=Friedrich", "/command"]) {
    assert.equal(isValidReturn(bad), false, bad);
    assert.equal(parseMoewenFragment(`#familyos-v1?mode=lighthouse&return=${encodeURIComponent(bad)}`)!.returnRoute, "/explore");
  }
  assert.equal(returnUrl("https://familienplaner.example/", "//evil.example"), "https://familienplaner.example/explore");
  assert.equal(buildMoewenLink("http://insecure.example/", "flashcards", null, "/explore"), null, "https only");
  assert.ok(!link.toLowerCase().includes("friedrich"), "no names in the link");
});

test("Textdetektiv: asks for material, checks the chosen passage, notices copying", () => {
  assert.equal(materialStatus(""), "missing");
  assert.equal(materialStatus("Vulkane sind Berge."), "short");
  const passage = "Vulkane entstehen dort, wo heißes Magma aus dem Erdinneren nach oben steigt. Bricht ein Vulkan aus, fließt Lava über die Hänge.";
  assert.equal(materialStatus(passage), "ok");
  assert.ok(passageFit("Wie entstehen Vulkane?", passage) >= 0.5);
  assert.ok(passageFit("Was fressen Pinguine?", passage) < 0.5);
  assert.ok(copiedShare("Vulkane entstehen dort wo heißes Magma aus dem Erdinneren nach oben steigt", passage) > 0.6);
  assert.ok(copiedShare("Unter der Erde ist es so heiß, dass Gestein flüssig wird und hochdrückt", passage) < 0.3);
});

test("parents' weekly load (0030): minutes and steps since Monday, open deadlines within 7 days", async () => {
  const { weekLoad, weekStart } = await import("../apps/web/lib/live/learning-overview.ts");
  const row = (o: Record<string, unknown>) => ({ child_person_id: "a", task_id: String(Math.random()), task_title: "x", due_on: null, method_id: "recall", state: "in_progress",
    steps_total: 4, steps_done: 1, steps_skipped: 0, checked_correct: 0, checked_total: 0, asked_parent: false, active_minutes: 10,
    started_at: null, completed_at: null, updated_at: "2026-12-07T09:00:00Z", ...o }) as never;
  assert.equal(weekStart("2026-12-09"), "2026-12-07");
  assert.equal(weekStart("2026-12-06"), "2026-11-30", "Sunday belongs to the week before");
  const rows = [row({}), row({ updated_at: "2026-12-05T09:00:00Z", active_minutes: 99, due_on: "2026-12-10" }),
    row({ due_on: "2026-12-12", state: "completed", steps_done: 4 }), row({ child_person_id: "b", active_minutes: 50 }), row({ due_on: "2026-12-20" })];
  assert.deepEqual(weekLoad(rows, "a", "2026-12-09"), { minutes: 30, steps: 6, deadlines: 1 });
});

test("Lernentwicklung: stage per method only from observed evidence; achievements from real milestones", async () => {
  const { methodStage, stairCounts, achievements } = await import("../packages/planning/src/learning/progress.ts");
  const r = (methodId: string, day: string, o: Record<string, unknown> = {}) => ({ taskId: `${methodId}-${day}`, methodId, state: "completed", day, askedParent: false, checkedCorrect: 0, checkedTotal: 0, ...o });
  assert.equal(methodStage([], "recall").stage, 0);
  assert.equal(methodStage([r("recall", "2026-12-01", { state: "paused" })], "recall").stage, 1, "started = Entdecken");
  assert.equal(methodStage([r("recall", "2026-12-01")], "recall").stage, 2, "one finished = Verstehen");
  assert.equal(methodStage([r("recall", "2026-12-01"), r("recall", "2026-12-01", { taskId: "b" })], "recall").stage, 2, "same day twice is not practice");
  assert.equal(methodStage([r("recall", "2026-12-01"), r("recall", "2026-12-03")], "recall").stage, 3);
  const weeks = [r("recall", "2026-12-01"), r("recall", "2026-12-04"), r("recall", "2026-12-09")];
  assert.equal(methodStage(weeks, "recall").stage, 4, "three days over a week, alone");
  assert.equal(methodStage([...weeks.slice(0, 2), r("recall", "2026-12-09", { askedParent: true })], "recall").stage, 3, "needed help last time");
  assert.equal(methodStage([...weeks.slice(0, 2), r("recall", "2026-12-09", { checkedCorrect: 2, checkedTotal: 3 })], "recall").stage, 3, "not all checked right");
  assert.equal(methodStage([...weeks.slice(0, 2), r("recall", "2026-12-05")], "recall").stage, 3, "less than a week apart");
  assert.deepEqual(stairCounts([...weeks, r("mindmap", "2026-12-02"), r("keyword", "2026-12-02", { state: "in_progress" })]), { 1: 1, 2: 1, 3: 0, 4: 1 });
  const tasks = new Map([["t1", { type: "exam" as const, dueOn: "2026-12-10" }], ["t2", { type: "presentation" as const, dueOn: null }]]);
  const a = (recs: ReturnType<typeof r>[]) => Object.fromEntries(achievements(recs, tasks).map(x => [x.id, x.earned]));
  assert.deepEqual(a([]), { effort: false, prepared: false, project: false });
  assert.equal(achievements([r("recall", "2026-12-01")], tasks)[0].progress, "1 von 5");
  assert.equal(a([r("recall", "2026-12-09", { taskId: "t1" })]).prepared, true, "before the test day");
  assert.equal(a([r("recall", "2026-12-10", { taskId: "t1" })]).prepared, false, "on the test day is too late");
  assert.equal(a([r("recall", "2026-12-09", { taskId: "t1", state: "paused" })]).prepared, false, "only finished counts");
  assert.equal(a([r("mindmap", "2026-12-02", { taskId: "t2" })]).project, true);
  assert.equal(a(["a", "b", "c", "d", "e"].map((x, i) => r("recall", `2026-12-0${i + 1}`, { taskId: x }))).effort, true);
});

test("second device: a journey is rebuilt from the server copy, paused at the next open step; finished ones are not", async () => {
  const { journeyFromServer, stepsFor } = await import("../apps/web/lib/live/coach-client.ts");
  const row = { task_id: "11111111-1111-4111-8111-111111111111", method_id: "recall", state: "in_progress", steps_total: 5, steps_done: 2, steps_skipped: 1, checked_correct: 1, checked_total: 2,
    asked_parent: true, active_minutes: 7, self_before: "new" as const, self_after: null, client_updated_at: "2026-12-06T10:00:00Z" };
  const j = journeyFromServer(row, null)!;
  assert.deepEqual(j.steps.map(s => s.state), ["done", "done", "skipped", "active", "pending"]);
  assert.deepEqual([j.state, j.index, j.activeMs, j.askedParent, j.checked.total], ["paused", 3, 420_000, true, 2]);
  assert.equal(journeyFromServer({ ...row, state: "completed" }, null), null);
  assert.equal(journeyFromServer({ ...row, steps_total: 9 }, null), null, "method changed: start fresh");
  assert.deepEqual(stepsFor("worked-example", "fractions"), ["warmup", "try", "similar", "self"]);
  assert.equal(journeyFromServer({ ...row, method_id: "worked-example", steps_total: 4, steps_done: 1, steps_skipped: 0 }, "fractions")!.special, "fractions");
});

test("parents see planned sessions: study steps, project stages and accepted reviews within 7 days", async () => {
  const { plannedSessions } = await import("../apps/web/lib/live/learning-overview.ts");
  const t = (o: Record<string, unknown>) => ({ id: String(Math.random()), childId: "a", title: "Mathe S. 3", dueOn: "2026-12-08", done: false, planEventId: null, parentTaskId: null, ...o });
  const out = plannedSessions([t({}), t({ title: "Wiederholen: Brüche" }), t({ planEventId: "e", dueOn: "2026-12-07" }), t({ parentTaskId: "p", dueOn: "2026-12-20" }),
    t({ parentTaskId: "p", done: true }), t({ childId: "b", title: "Wiederholen: x" })], "a", "2026-12-06");
  assert.deepEqual(out.map(x => [x.title, x.dueOn]), [["Mathe S. 3", "2026-12-07"], ["Wiederholen: Brüche", "2026-12-08"]]);
});

test("Anstehend (7 Tage) counts open journey deadlines and planned sessions, each task once", async () => {
  const { weekLoad } = await import("../apps/web/lib/live/learning-overview.ts");
  const row = { child_person_id: "a", task_id: "t1", task_title: "x", due_on: "2026-12-08", method_id: "recall", state: "in_progress", steps_total: 4, steps_done: 1, steps_skipped: 0,
    checked_correct: 0, checked_total: 0, asked_parent: false, active_minutes: 0, started_at: null, completed_at: null, updated_at: "2026-12-07T09:00:00Z" };
  assert.equal(weekLoad([row], "a", "2026-12-07", [{ id: "t1" }, { id: "t2" }]).deadlines, 2);
  assert.equal(weekLoad([], "a", "2026-12-07", [{ id: "t2" }, { id: "t3" }]).deadlines, 2, "planned sessions count without any journey");
});

test("Lernziel: the chosen goal picks a fitting released method, keeps a fitting one", async () => {
  const { methodForGoal, recommend, METHODS } = await import("../packages/planning/src/learning/index.ts");
  const rec = recommend({ title: "Sachtext über Vulkane lesen", subject: "Deutsch" }, { today: "2026-12-06" });
  assert.equal(methodForGoal("understand", rec.primary, rec), rec.primary, "fits already");
  for (const g of ["remember", "apply", "produce", "plan", "correct"] as const) {
    const m = methodForGoal(g, rec.primary, rec)!;
    assert.ok(METHODS[m].goals.includes(g) && METHODS[m].status === "released", `${g} → ${m}`);
  }
});
