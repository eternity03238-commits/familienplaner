import { test } from "node:test";
import assert from "node:assert/strict";
import { badgesFor, goalArt } from "../apps/web/lib/live/badges.ts";

test("badges: earned only when a whole plan / project is done, backpack on 5 different days", () => {
  const none = badgesFor([{ title: "Mathe: Üben", done: true, planEventId: "e1" }, { title: "Mathe: Probetest", done: false, planEventId: "e1" }]);
  assert.equal(none.find(b => b.id === "plan")!.earned, false);
  const plan = badgesFor([{ title: "a", done: true, planEventId: "e1" }, { title: "b", done: true, planEventId: "e1" }]);
  assert.equal(plan.find(b => b.id === "plan")!.earned, true);
  const proj = badgesFor([{ title: "s1", done: true, parentTaskId: "p" }]);
  assert.equal(proj.find(b => b.id === "project")!.earned, true);
  const days = (n: number) => Array.from({ length: n }, (_, i) => ({ title: "Ranzen packen", done: true, seriesId: "s", doneAt: `2026-12-0${i + 1}T18:00:00Z` }));
  assert.equal(badgesFor(days(4)).find(b => b.id === "backpack")!.earned, false);
  assert.equal(badgesFor([...days(4), ...days(4)]).find(b => b.id === "backpack")!.earned, false, "same day twice counts once");
  assert.equal(badgesFor(days(5)).find(b => b.id === "backpack")!.earned, true);
});

test("goalArt picks outing / family / present, reached wins", () => {
  assert.equal(goalArt("Kinoabend", false, false), "goal-experience");
  assert.equal(goalArt("Pizza-Abend", false, false), "goal-family");
  assert.equal(goalArt("Lego-Set", true, false), "goal-family");
  assert.equal(goalArt("Lego-Set", false, false), "goal-wish");
  assert.equal(goalArt("Zoo", false, true), "goal-reached");
});
