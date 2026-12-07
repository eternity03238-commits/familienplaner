import { test } from "node:test";
import assert from "node:assert/strict";
import { dayPart, parentHome, type HomeTask } from "../apps/web/lib/live/parent-home.ts";

const members = [
  { personId: "k1", name: "Kind A", role: "child" as const, isMe: false },
  { personId: "k2", name: "Kind B", role: "child" as const, isMe: false },
  { personId: "p1", name: "Elternteil", role: "guardian" as const, isMe: true },
  { personId: "p2", name: "Partner", role: "adult" as const, isMe: false }
];
const T = (o: Partial<HomeTask> & { id: string; childId: string; title: string }): HomeTask =>
  ({ dueOn: "2026-12-07", done: false, seriesId: null, planEventId: null, subject: null, parentTaskId: null, createdBy: null, byChild: false, ...o });
const today = "2026-12-07";
const tasks: HomeTask[] = [
  T({ id: "a", childId: "k1", title: "Mathe S. 12" }),
  T({ id: "b", childId: "k1", title: "Englisch", dueOn: "2026-12-05" }),
  T({ id: "c", childId: "k2", title: "Lesen", done: true }),
  T({ id: "s1", childId: "k1", title: "Geographie-Test: Üben 1", planEventId: "e1", dueOn: "2026-12-07", subject: "Geographie", done: true }),
  T({ id: "h", childId: "p1", title: "Hilfe bei: Teilbarkeitsregeln", createdBy: "k1", byChild: true, dueOn: null }),
  T({ id: "r", childId: "p1", title: "Schrank umstellen", createdBy: "k2", byChild: true, dueOn: null }),
  T({ id: "x", childId: "k2", title: "Referat", dueOn: "2026-12-10" })
];

test("dayPart: morning, afternoon, evening (Abendcheck from 18:00)", () => {
  assert.equal(dayPart(7), "morning"); assert.equal(dayPart(12), "afternoon"); assert.equal(dayPart(17), "afternoon"); assert.equal(dayPart(18), "evening");
});

test("parent home: one card per person, children first, own card is „Du“", () => {
  const h = parentHome({ members, tasks, today, hour: 16 });
  assert.deepEqual(h.persons.map(p => p.name), ["Kind A", "Kind B", "Du", "Partner"]);
  const a = h.persons[0];
  assert.equal(a.note, "Geographie-Test morgen"); // test tomorrow wins over the next task
  assert.deepEqual(a.flag, { text: "braucht Hilfe", tone: "help" });
  assert.equal(h.persons[1].note, "Alles geschafft");
  assert.deepEqual(h.persons[2].flag, { text: "2 Bitten offen", tone: "ask" });
  assert.equal(h.persons[3].note, "Heute frei");
  assert.ok(h.persons.every(p => p.href.endsWith(`kind=${p.id}`)));
});

test("parent home: needs only hold things with an action; late homework per child", () => {
  const h = parentHome({ members, tasks, goals: [{ id: "g", child_person_id: "k2", title: "Kinoabend", status: "redeem_requested" }], today, hour: 16 });
  assert.deepEqual(h.needs.map(n => n.kind), ["help", "request", "goal", "late"]);
  assert.equal(h.needs[0].tip, "Teilbarkeitsregeln");
  assert.equal(h.needs[0].text, "Kind A braucht Hilfe bei Teilbarkeitsregeln");
  assert.equal(h.needs[3].text, "Kind A: 1 Aufgabe überfällig");
  assert.match(h.sub, /Kind B ist fertig\. Kind A braucht dich\./);
  assert.match(h.headline, /^Noch \d+ Aufgaben? heute\.$/);
});

test("parent home: week band of 7 days with tests and due homework; evening check", () => {
  const h = parentHome({ members, tasks, today, hour: 19 });
  assert.equal(h.week.length, 7);
  assert.deepEqual(h.week[1].tests, [{ who: "Kind A", label: "Geographie-Test" }]);
  assert.equal(h.week[3].dueCount, 1);
  assert.equal(h.part, "evening");
  assert.match(h.headline, /^Abendcheck: /);
  const morning = parentHome({ members, tasks: [], today, hour: 8 });
  assert.equal(morning.headline, "Alle im Takt.");
  assert.equal(morning.needs.length, 0);
});

test("berlinHour: real hour in Berlin, also around midnight and in summer time", async () => {
  const { berlinHour } = await import("../apps/web/lib/live/parent-home.ts");
  assert.equal(berlinHour(Date.parse("2026-12-07T11:45:00Z")), 12);
  assert.equal(berlinHour(Date.parse("2026-12-07T17:30:00Z")), 18);
  assert.equal(berlinHour(Date.parse("2026-12-07T23:10:00Z")), 0);
  assert.equal(berlinHour(Date.parse("2026-07-01T16:00:00Z")), 18);
  assert.equal(dayPart(Number.NaN), "afternoon");
});
