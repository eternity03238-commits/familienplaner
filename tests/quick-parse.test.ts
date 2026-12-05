import test from "node:test";
import assert from "node:assert/strict";
import { berlinToUtc, parseQuick, type QuickContext } from "../apps/web/lib/quick/parse.ts";

// Monday, 30 Nov 2026, 09:00 Berlin
const ctx: QuickContext = { children: [{ id: "mia", name: "Mia" }, { id: "ben", name: "Ben" }], meId: "me", now: new Date("2026-11-30T08:00:00Z") };
const p = (s: string) => parseQuick(s, ctx);

test("child event with weekday and time, default one hour", () => {
  const d = p("Mia Freitag 15 Uhr Schwimmen");
  assert.deepEqual({ ...d }, { kind: "event", personId: "mia", forFamily: false, title: "Schwimmen", date: "2026-12-04", start: "15:00", end: "16:00", allDay: false, repeat: null, until: null, missing: [] });
});

test("time ranges in several spellings", () => {
  assert.deepEqual([p("Ben Dienstag von 16 bis 17:30 Uhr Fußball").start, p("Ben Dienstag von 16 bis 17:30 Uhr Fußball").end], ["16:00", "17:30"]);
  const r = p("Mia morgen 15-17 Uhr Geburtstag bei Lea");
  assert.deepEqual([r.date, r.start, r.end, r.title], ["2026-12-01", "15:00", "17:00", "Geburtstag bei Lea"]);
  assert.equal(p("Elternabend am 3.12. um 19:30").start, "19:30");
  assert.equal(p("Elternabend am 3.12. um 19.30").end, "20:30");
});

test("tasks for children: homework words or a 'bis' deadline", () => {
  const t = p("Ben Mathe-Hausaufgabe bis Donnerstag");
  assert.deepEqual([t.kind, t.personId, t.title, t.date, t.allDay], ["task", "ben", "Mathe-Hausaufgabe", "2026-12-03", true]);
  const v = p("Mia Vokabeln Unit 3 lernen bis 10.12.");
  assert.deepEqual([v.kind, v.date, v.title], ["task", "2026-12-10", "Vokabeln Unit 3 lernen"]);
  assert.equal(p("Ich Steuererklärung bis Freitag").kind, "event", "tasks exist only for children; for parents it stays an event");
});

test("family events, all-day, relative days, dates with month names and next week", () => {
  const f = p("Wir Samstag Oma besuchen");
  assert.deepEqual([f.forFamily, f.allDay, f.date, f.title, f.personId], [true, true, "2026-12-05", "Oma besuchen", "me"]);
  assert.equal(p("heute Kino").date, "2026-11-30");
  assert.equal(p("übermorgen Zahnarzt").date, "2026-12-02");
  assert.equal(p("Wandertag am 5. Januar").date, "2027-01-05", "past month → next year");
  assert.equal(p("nächsten Freitag Ausflug").date, "2026-12-11", "Friday of next week");
  assert.equal(p("Montag Training").date, "2026-11-30", "same weekday = today");
  assert.equal(p("Mias Training Mittwoch 17 Uhr").personId, "mia", "possessive name");
});

test("missing parts are named, invalid dates and times are not invented", () => {
  assert.deepEqual(p("Zahnarzt").missing, ["Tag fehlt, bitte auswählen."]);
  assert.equal(p("Treffen 31.02.").date, null);
  assert.equal(p("Ben Raum 25 Uhr").start, null);
  assert.equal(p("Mia 3 Bücher kaufen morgen").start, null, "a bare number is not a time");
  assert.deepEqual(p("Mia morgen").missing, ["Bitte kurz beschreiben, worum es geht."]);
});

test("Berlin wall clock → UTC across daylight saving time", () => {
  assert.equal(berlinToUtc("2026-12-04", "15:00"), "2026-12-04T14:00:00.000Z");
  assert.equal(berlinToUtc("2026-07-04", "15:00"), "2026-07-04T13:00:00.000Z");
  assert.equal(berlinToUtc("2027-03-28", "12:00"), "2027-03-28T10:00:00.000Z", "day of the spring change");
});

test("repetitions: every weekday, plural weekdays, two-weekly, monthly, 'bis' ends the series", () => {
  const a = p("Mia jeden Dienstag 16 Uhr Schwimmen");
  assert.deepEqual([a.repeat, a.date, a.start, a.title], ["weekly", "2026-12-01", "16:00", "Schwimmen"]);
  const b = p("Ben montags 17:30 Fußball bis 20.12.");
  assert.deepEqual([b.repeat, b.date, b.until, b.start, b.title, b.kind], ["weekly", "2026-11-30", "2026-12-20", "17:30", "Fußball", "event"]);
  const c = p("Wir alle zwei Wochen Samstag Oma besuchen");
  assert.deepEqual([c.repeat, c.forFamily, c.date, c.title], ["biweekly", true, "2026-12-05", "Oma besuchen"]);
  assert.equal(p("Miete überweisen monatlich am 1.12.").repeat, "monthly");
  const d = p("Mia täglich Vokabeln üben");
  assert.deepEqual([d.repeat, d.kind, d.date, d.title], ["daily", "task", "2026-11-30", "Vokabeln üben"], "a series without a first day starts today");
  assert.equal(p("Mia Freitag 15 Uhr Schwimmen").repeat, null, "no repetition unless asked");
  assert.equal(p("Ben Mathe bis Donnerstag").kind, "task", "'bis' without repetition stays a deadline");
});

test("school-night and school-day repeats (tasks only)", async () => {
  const { parseQuick } = await import("../apps/web/lib/quick/parse.ts");
  const ctx = { children: [{ id: "c1", name: "Friedrich" }], meId: "me", now: new Date("2026-12-06T10:00:00Z") };
  const a = parseQuick("Friedrich Ranzen packen So-Do", ctx);
  assert.equal(a.repeat, "schoolnights"); assert.equal(a.kind, "task"); assert.equal(a.title, "Ranzen packen");
  const b = parseQuick("Friedrich Lesen werktags", ctx);
  assert.equal(b.repeat, "schooldays");
});
