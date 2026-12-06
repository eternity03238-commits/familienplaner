import { test } from "node:test";
import assert from "node:assert/strict";
import { familyStats, monday } from "../apps/web/lib/live/stats.ts";

test("monday of the week", () => {
  assert.equal(monday("2026-12-06"), "2026-11-30"); // Sunday
  assert.equal(monday("2026-11-30"), "2026-11-30");
});

test("family stats: week states, rate, best weekday", () => {
  const today = "2026-12-03"; // Thursday
  const rows = [
    { person: "f", day: "2026-11-30", done: true }, { person: "f", day: "2026-11-30", done: true },
    { person: "f", day: "2026-12-01", done: true }, { person: "f", day: "2026-12-01", done: false },
    { person: "f", day: "2026-12-03", done: false },
    { person: "l", day: "2026-11-30", done: true },
  ];
  const s = familyStats(rows, ["f", "l"], today);
  assert.deepEqual(s.week[0].days, ["done", "missed", "free", "open", "future", "future", "future"]);
  assert.deepEqual(s.week[1].days.slice(0, 2), ["done", "free"]);
  assert.equal(s.rate, 4 / 5, "today's open task does not count against the rate yet");
  assert.equal(s.best, null, "too little data for a best weekday");
});

test("best weekday needs enough data", () => {
  const rows = [];
  for (const d of ["2026-11-02", "2026-11-09", "2026-11-16"]) rows.push({ person: "f", day: d, done: true });       // Mondays
  for (const d of ["2026-11-03", "2026-11-10", "2026-11-17"]) rows.push({ person: "f", day: d, done: false });      // Tuesdays
  const s = familyStats(rows, ["f"], "2026-11-20");
  assert.equal(s.best, 0);
});

test("a tie at the top names no best weekday", () => {
  const rows = [];
  for (const d of ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-03", "2026-11-10", "2026-11-17"]) rows.push({ person: "f", day: d, done: true });
  for (const d of ["2026-11-04", "2026-11-11", "2026-11-18"]) rows.push({ person: "f", day: d, done: false });
  assert.equal(familyStats(rows, ["f"], "2026-11-20").best, null);
});
