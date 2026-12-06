import test from "node:test";
import assert from "node:assert/strict";
import { HomeworkRequest, normalise, prompt, TOOL } from "../packages/ai/src/homework.ts";

const TODAY = "2026-12-01";

test("normalise: trims, dedupes, keeps sane dates, caps the list", () => {
  const r = normalise({ tasks: [
    { title: "  Mathe:  S. 34 Nr. 2 ", due_on: "2026-12-02" },
    { title: "mathe: s. 34 nr. 2", due_on: null },
    { title: "Englisch Vokabeln", due_on: "2030-01-01" },
    { title: "Deutsch Text lesen", due_on: "gestern" },
    { title: "   ", due_on: null }
  ] }, TODAY);
  assert.deepEqual(r.proposals, [
    { title: "Mathe: S. 34 Nr. 2", dueOn: "2026-12-02", details: null },
    { title: "Englisch Vokabeln", dueOn: null, details: null },
    { title: "Deutsch Text lesen", dueOn: null, details: null }
  ]);
  assert.equal(r.note, null);
  const many = normalise({ tasks: Array.from({ length: 30 }, (_, i) => ({ title: `A${i}`, due_on: null })) }, TODAY);
  assert.equal(many.proposals.length, 15);
});

test("normalise: garbage or nothing found gives a friendly note, never throws", () => {
  assert.match(normalise({ nope: 1 }, TODAY).note!, /nicht ausgewertet/);
  assert.match(normalise({ tasks: [] }, TODAY).note!, /keine Hausaufgaben/);
  assert.equal(normalise({ tasks: [], note: "Das Bild ist unscharf." }, TODAY).note, "Das Bild ist unscharf.");
});

test("request: only image data URLs; prompt carries no family data", () => {
  assert.equal(HomeworkRequest.safeParse({ image: "data:image/jpeg;base64,AAAA" }).success, true);
  assert.equal(HomeworkRequest.safeParse({ image: "https://evil.example/x.jpg" }).success, false);
  assert.equal(HomeworkRequest.safeParse({ image: "data:image/svg+xml;base64,AAAA" }).success, false);
  const p = prompt(TODAY, "Dienstag");
  assert.match(p, /2026-12-01/);
  assert.equal(TOOL.input_schema.required[0], "tasks");
});

test("long diary text: short heading, full details kept (up to 2000)", () => {
  const long = "Teilbarkeitsregeln (bis 10 ohne 7), schriftlich Rechnen oder im Kopf, Potenzieren, Quadratzahlen (bis 20), Stellenwertsysteme, Römische Zahlen, Rechengesetze, Vorrangregeln, Terme, Gleichungen, Ungleichungen, Diagramme lesen und zeichnen";
  const r = normalise({ tasks: [{ title: "Mathe: Klassenarbeit lernen", details: long, due_on: "2026-12-09" }, { title: "Deutsch: Gedicht", details: "Deutsch: Gedicht", due_on: null }] }, "2026-12-06");
  assert.equal(r.proposals[0].title, "Mathe: Klassenarbeit lernen");
  assert.equal(r.proposals[0].details, long);
  assert.ok(long.length > 200);
  assert.equal(r.proposals[1].details, null, "details that only repeat the heading are dropped");
});
