import test from "node:test";
import assert from "node:assert/strict";
import { mapLessons, pickStudent } from "../apps/web/lib/beste/map.ts";

const L = (date: string, subject: { id: number; name: string }, notes: { id: number; type: string; description?: string }[] = [], nr = 1) =>
  ({ id: Math.random(), nr, subject: { ...subject, local_id: subject.name.slice(0, 2) }, day: { date }, notes: notes.map(n => ({ id: n.id, description: n.description ?? "", type: { name: n.type } })), teachers: [{ name: "X" }] });
const EN = { id: 1, name: "Englisch" }, MA = { id: 2, name: "Mathematik" }, GE = { id: 3, name: "Geschichte" };
const TODAY = "2026-12-07";

test("homework is due on the lesson it is entered at; only homework and exams pass", () => {
  const items = mapLessons([
    L("2026-12-09", EN, [{ id: 10, type: "Hausaufgabe", description: "Vokabeln Unit 3\nlernen" }, { id: 11, type: "Stundeninhalt", description: "can/can't" }]),
    L("2026-12-05", MA, [{ id: 12, type: "Sonstige Leistung", description: "Note 2" }]),
    L("2026-12-11", MA, [{ id: 13, type: "Klassenarbeit", description: "Brüche" }])
  ], TODAY);
  assert.deepEqual(items.map(i => [i.kind, i.title, i.date, i.subject]), [
    ["homework", "Englisch: Vokabeln Unit 3", "2026-12-09", "Englisch"],
    ["exam", "Klassenarbeit Mathematik", "2026-12-11", "Mathematik"]
  ]);
  assert.ok(!JSON.stringify(items).includes("can/can't") && !JSON.stringify(items).includes("Note"), "lesson content and grades never pass");
});

test("this week's past homework is gone; double periods count once (different note ids, same text)", () => {
  const items = mapLessons([
    L("2026-12-04", GE, [{ id: 1, type: "Hausaufgabe", description: "Quelle lesen" }]),
    L("2026-12-08", GE, [{ id: 2, type: "Hausaufgabe", description: "Arbeitsblatt" }], 1),
    L("2026-12-08", GE, [{ id: 3, type: "Hausaufgabe", description: "Arbeitsblatt" }], 2),
    L("2026-12-09", MA, [{ id: 4, type: "Klassenarbeit", description: "" }], 3),
    L("2026-12-09", MA, [{ id: 5, type: "Klassenarbeit", description: "" }], 4)
  ], TODAY);
  assert.deepEqual(items.map(i => `${i.kind}:${i.title}:${i.date}`), ["homework:Geschichte: Arbeitsblatt:2026-12-08", "exam:Klassenarbeit Mathematik:2026-12-09"]);
  assert.deepEqual(mapLessons([{ nonsense: true }, null], TODAY), []);
});

test("student match by first name, or the only one", () => {
  assert.equal(pickStudent([{ id: 5, forename: "Friedrich Werner" }, { id: 6, forename: "Ida" }], "Friedrich"), "5");
  assert.equal(pickStudent([{ id: 7, forename: "Max" }], "Friedrich"), "7");
  assert.equal(pickStudent([{ id: 5, forename: "A" }, { id: 6, forename: "B" }], "Friedrich"), null);
});

test("'Sonstige Leistung' in the future becomes a test (subject and date only, never its text)", () => {
  const GEO = { id: 9, name: "Geografie" };
  const items = mapLessons([L("2026-12-08", GEO, [{ id: 30, type: "Sonstige Leistung", description: "Kurztest Kontinente, Note folgt" }]),
    L("2026-12-08", GEO, [{ id: 31, type: "Sonstige Leistung", description: "Kurztest Kontinente, Note folgt" }], 2)], TODAY);
  assert.deepEqual(items.map(i => [i.kind, i.title, i.date]), [["exam", "Test Geografie", "2026-12-08"]]);
  assert.ok(!JSON.stringify(items).includes("Note") && !JSON.stringify(items).includes("Kontinente"));
});

test("exam topic (0024): announced topic kept, grade-like lines never", async () => {
  const { examTopic, mapLessons } = await import("../apps/web/lib/beste/map.ts");
  assert.equal(examTopic("Thema: Klimazonen\nSeite 34–40"), "Klimazonen · Seite 34–40");
  assert.equal(examTopic("Bruchrechnung\nNote: 2"), "Bruchrechnung");
  assert.equal(examTopic("Punkte 18/20"), null);
  assert.equal(examTopic(""), null);
  const it = mapLessons([L("2026-12-11", MA, [{ id: 40, type: "Klassenarbeit", description: "Brüche\nKürzen und Erweitern" }])], TODAY)[0];
  assert.equal(it.topic, "Brüche · Kürzen und Erweitern");
});
