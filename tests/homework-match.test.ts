import { test } from "node:test";
import assert from "node:assert/strict";
import { matchProposal, subjectOf, topicOf } from "../apps/web/lib/live/homework-match.ts";

const exams = [{ eventId: "ev-geo", subject: "Geographie", testDay: "2026-12-08" }, { eventId: "ev-ma", subject: "Mathematik", testDay: "2026-12-09" }];

test("subjects from short forms", () => {
  assert.equal(subjectOf("Mathe: S. 34"), "mathematik");
  assert.equal(subjectOf("Geo: Test lernen"), "geographie");
  assert.equal(subjectOf("Geographie"), "geographie");
  assert.equal(subjectOf("Kuss"), null);
});

test("a 'Test lernen' line from the diary feeds the topic of the matching exam", () => {
  const m = matchProposal({ title: "Geo: Test lernen – Maßstab, Atlas, Großlandschaften", dueOn: "2026-12-08" }, [], exams);
  assert.deepEqual(m, { kind: "exam", eventId: "ev-geo", subject: "Geographie", testDay: "2026-12-08", topic: "Maßstab, Atlas, Großlandschaften" });
  const k = matchProposal({ title: "Mathe: Klassenarbeit lernen – Teilbarkeitsregeln, Potenzieren", dueOn: "2026-12-08" }, [], exams);
  assert.equal(k.kind, "exam", "a day off still matches");
  assert.equal(topicOf("Englisch: Vokabeltest Unit 3"), "Unit 3");
});

test("same homework already there (beste.schule or earlier photo) → duplicate; else new", () => {
  const tasks = [{ id: "t1", title: "Mathematik: Buch S. 34 Nr. 2a-c", dueOn: "2026-12-08", done: false, subject: "Mathematik", source: "beste_schule" }];
  assert.equal(matchProposal({ title: "Mathe: S. 34 Nr. 2a-c", dueOn: "2026-12-08" }, tasks, exams).kind, "duplicate");
  assert.equal(matchProposal({ title: "Mathe: S. 40 Nr. 5", dueOn: "2026-12-08" }, tasks, exams).kind, "new");
  assert.equal(matchProposal({ title: "Deutsch: Gedicht lernen", dueOn: "2026-12-08" }, tasks, exams).kind, "new");
  const earlier = [{ title: "Deutsch: Gedicht lernen", dueOn: "2026-12-08" }];
  assert.equal(matchProposal({ title: "Deutsch: Gedicht auswendig lernen", dueOn: "2026-12-08" }, [], [], earlier).kind, "duplicate", "the same line twice in one photo");
});

test("diary appointments are suggested as Termin", async () => {
  const { looksLikeEvent } = await import("../apps/web/lib/live/homework-match.ts");
  assert.equal(looksLikeEvent({ title: "Wandertag – Rucksack mitbringen", dueOn: "2026-12-11" }), true);
  assert.equal(looksLikeEvent({ title: "Elternabend 19 Uhr", dueOn: "2026-12-10" }), true);
  assert.equal(looksLikeEvent({ title: "Mathe: S. 34 Nr. 2", dueOn: "2026-12-08" }), false);
  assert.equal(looksLikeEvent({ title: "Bücher abgeben", dueOn: null, isEvent: true }), true, "the model may say so too");
});
