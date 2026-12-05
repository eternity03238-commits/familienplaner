import test from "node:test";
import assert from "node:assert/strict";
import { mapLessons, pickStudent } from "../apps/web/lib/beste/map.ts";

const L = (date: string, subject: { id: number; name: string }, notes: { id: number; type: string; description?: string }[] = []) =>
  ({ id: Math.random(), subject: { ...subject, local_id: subject.name.slice(0, 2) }, day: { date }, notes: notes.map(n => ({ id: n.id, description: n.description ?? "", type: { name: n.type } })), teachers: [{ name: "X" }] });
const EN = { id: 1, name: "Englisch" }, MA = { id: 2, name: "Mathematik" };
const TODAY = "2026-12-07";

test("homework is due at the next lesson of the same subject; only homework and exams pass", () => {
  const items = mapLessons([
    L("2026-12-07", EN, [{ id: 10, type: "Hausaufgabe", description: "Vokabeln Unit 3\nlernen" }, { id: 11, type: "Stundeninhalt", description: "can/can't" }]),
    L("2026-12-09", EN),
    L("2026-12-08", MA, [{ id: 12, type: "Sonstige Leistung", description: "Note" }]),
    L("2026-12-11", MA, [{ id: 13, type: "Klassenarbeit", description: "Brüche" }])
  ], TODAY);
  assert.deepEqual(items.map(i => [i.kind, i.title, i.date, i.subject]), [
    ["homework", "Englisch: Vokabeln Unit 3", "2026-12-09", "Englisch"],
    ["exam", "Klassenarbeit Mathematik: Brüche", "2026-12-11", "Mathematik"]
  ]);
  assert.ok(!JSON.stringify(items).includes("can/can't") && !JSON.stringify(items).includes("Note"), "lesson content and grades never pass");
});

test("old homework and past exams are skipped; without a next lesson the due date is a week later; versions change with content", () => {
  const a = mapLessons([L("2026-11-20", EN, [{ id: 1, type: "Hausaufgabe", description: "alt" }]), L("2026-12-01", MA, [{ id: 2, type: "Klassenarbeit" }]),
    L("2026-12-07", MA, [{ id: 3, type: "Hausaufgabe", description: "" }])], TODAY);
  assert.deepEqual(a.map(i => [i.title, i.date]), [["Mathematik: Hausaufgabe", "2026-12-14"]]);
  const b = mapLessons([L("2026-12-07", MA, [{ id: 3, type: "Hausaufgabe", description: "S. 34" }])], TODAY);
  assert.notEqual(a[0].version, b[0].version);
  assert.deepEqual(mapLessons([{ nonsense: true }, null], TODAY), []);
});

test("student match by first name, or the only one", () => {
  assert.equal(pickStudent([{ id: 5, forename: "Friedrich Werner" }, { id: 6, forename: "Ida" }], "Friedrich"), "5");
  assert.equal(pickStudent([{ id: 7, forename: "Max" }], "Friedrich"), "7");
  assert.equal(pickStudent([{ id: 5, forename: "A" }, { id: 6, forename: "B" }], "Friedrich"), null);
});
