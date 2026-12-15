import test from "node:test";
import assert from "node:assert/strict";
import { tipsFor } from "../apps/web/lib/live/task-tips.ts";

test("tips pick a fitting learning method", () => {
  assert.equal(tipsFor({ title: "Englisch: Vokabeln Unit 3" }).method, "Karteikarten mit Selbsttest");
  assert.equal(tipsFor({ title: "Mathe S. 34 Nr. 2" }).method, "Lösungsweg erklären");
  assert.equal(tipsFor({ title: "Geografie-Test: Probetest und Lücken schließen", source: "learning_plan" }).method, "Selbsttest wie in der Arbeit");
  assert.equal(tipsFor({ title: "Mathematik-Arbeit: Üben", source: "learning_plan" }).method, "Über mehrere Tage wiederholen");
  assert.equal(tipsFor({ title: "Ranzen packen", seriesId: "s" }).method, "Checkliste");
  assert.equal(tipsFor({ title: "Zimmer aufräumen" }).method, "Erster Schritt");
  assert.ok(tipsFor({ title: "x" }).steps.every(s => s.length < 140), "short steps");
});
