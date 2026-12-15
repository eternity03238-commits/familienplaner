import test from "node:test";
import assert from "node:assert/strict";
import { digestText } from "../apps/web/lib/push/digest.ts";

test("evening overview: events by time first, then tasks; four lines and a count", () => {
  const t = digestText([
    { kind: "task", line: "Mathe S. 34", sort_at: "2026-12-02T00:00:00Z" },
    { kind: "event", line: "16:00 Schwimmen", sort_at: "2026-12-02T15:00:00Z" },
    { kind: "event", line: "08:00 Schule Ausflug", sort_at: "2026-12-02T07:00:00Z" },
    { kind: "child_task", line: "Mia: Lesen", sort_at: "2026-12-02T00:00:00Z" },
    { kind: "child_task", line: "Ben: Englisch", sort_at: "2026-12-02T00:00:00Z" }
  ])!;
  assert.equal(t.title, "Morgen bei euch");
  assert.equal(t.body, "📅 08:00 Schule Ausflug\n📅 16:00 Schwimmen\n✅ Mathe S. 34\n✅ Mia: Lesen\n+ 1 weitere");
  assert.equal(digestText([]), null, "nothing tomorrow → no message");
});
