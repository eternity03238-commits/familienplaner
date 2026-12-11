import { test } from "node:test";
import assert from "node:assert/strict";
import { inboxItems, readSeen, writeSeen } from "../apps/web/lib/live/parent-inbox.ts";

const names = { k1: "Kind A", k2: "Kind B" };
const today = "2026-12-11", yesterday = "2026-12-10";
const M = (day: string, mood: number, shared = false, went_well: string | null = null) => ({ day, mood, shared, went_well, do_better: null, thoughts: null });

test("inbox: wishes, redeem requests and today's mood; low mood first", () => {
  const items = inboxItems({ names, today, yesterday,
    goals: [{ id: "g1", child_person_id: "k2", title: "Kinoabend", status: "proposed" }, { id: "g2", child_person_id: "k1", title: "Eis", status: "redeem_requested" },
      { id: "g3", child_person_id: "k1", title: "Zoo", status: "active" }],
    moods: { k1: [M(today, 2, true, "Sport")], k2: [M("2026-12-01", 5)] } });
  assert.deepEqual(items.map(i => i.kind), ["mood", "redeem", "wish"]);
  assert.equal(items[0].title, "Kind A fühlt sich heute nicht so gut");
  assert.equal(items[0].body, "Gut lief: Sport");
  assert.equal(items[2].title, "Kind B wünscht sich „Kinoabend“");
});

test("inbox: a changed mood or new words is a new message; unshared texts stay hidden", () => {
  const a = inboxItems({ names, today, yesterday, goals: [], moods: { k1: [M(today, 4)] } })[0];
  const b = inboxItems({ names, today, yesterday, goals: [], moods: { k1: [M(today, 4, true, "Mathe")] } })[0];
  const c = inboxItems({ names, today, yesterday, goals: [], moods: { k1: [M(today, 3)] } })[0];
  assert.notEqual(a.key, b.key); assert.notEqual(a.key, c.key);
  assert.equal(a.body, "Nur das Gesicht geteilt, keine Worte.");
  const y = inboxItems({ names, today, yesterday, goals: [], moods: { k1: [M(yesterday, 5)] } })[0];
  assert.equal(y.title, "Kind A fühlt sich gestern super");
});

test("seen store: robust to junk, capped", () => {
  assert.equal(readSeen("nope").size, 0);
  assert.deepEqual([...readSeen('["a",1,"b"]')], ["a", "b"]);
  assert.equal(writeSeen(new Set(Array.from({ length: 250 }, (_, i) => `k${i}`)), ["new"]).length, 200);
});
