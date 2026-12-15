import test from "node:test";
import assert from "node:assert/strict";
import { formatLeft, leftMs, suggestMinutes } from "../apps/web/lib/live/timer.ts";

test("timer: rest from end time, frozen while paused, never negative; format and suggestion", () => {
  const base = { taskId: "t", title: "x", minutes: 15 };
  assert.equal(leftMs({ ...base, endsAt: 10_000, pausedLeftMs: null }, 4_000), 6_000);
  assert.equal(leftMs({ ...base, endsAt: null, pausedLeftMs: 90_000 }, 999_999), 90_000);
  assert.equal(leftMs({ ...base, endsAt: 1_000, pausedLeftMs: null }, 5_000), 0);
  assert.equal(formatLeft(125_000), "2:05"); assert.equal(formatLeft(400), "0:01");
  assert.equal(suggestMinutes("Mathematik-Arbeit: Üben"), 20); assert.equal(suggestMinutes("Mathe S. 34"), 15);
});
