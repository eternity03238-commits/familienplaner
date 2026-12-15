import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CONNECTIONS, STATUS_LABEL } from "../apps/web/lib/live/connections.ts";
import { toFamily } from "../apps/web/lib/live/session.ts";

test("connections page never claims a connection that does not exist", () => {
  assert.deepEqual(CONNECTIONS.map(c => c.id), ["google_calendar", "lernsax", "vpplan", "beste_schule", "dls"]);
  for (const c of CONNECTIONS) {
    const text = [c.what, ...c.how, c.until, STATUS_LABEL[c.status]].join(" ");
    assert.doesNotMatch(text, /\bverbunden\b(?! ist)|synchronisiert|aktiv/i, `${c.id} must not sound connected`);
    assert.ok(c.how.length > 0 && c.until.length > 0, `${c.id} explains how and what until then`);
  }
  assert.equal(CONNECTIONS.filter(c => c.status === "next").map(c => c.id).join(), "google_calendar,beste_schule", "Google Calendar first; beste.schule after the official OAuth API was confirmed (ADR-0011)");
  const school = CONNECTIONS.filter(c => c.id !== "google_calendar").map(c => c.how.join(" ")).join(" ");
  assert.match(school, /offizi/, "school portals only through official ways (rule 6)");
});

test("my_family rows become one family with roles; empty means no family", () => {
  assert.equal(toFamily([]), null);
  const f = toFamily([
    { family_id: "f", family_name: "Sommer", person_id: "p1", display_name: "Alex", role: "adult", is_me: true },
    { family_id: "f", family_name: "Sommer", person_id: "p2", display_name: "Mia", role: "child", is_me: false }
  ]);
  assert.equal(f?.familyName, "Sommer");
  assert.deepEqual(f?.members.map(m => `${m.role}:${m.name}:${m.isMe}`), ["adult:Alex:true", "child:Mia:false"]);
});

test("live parent frame never renders demo screens or the demo banner", () => {
  const src = readFileSync(new URL("../apps/web/components/command/CommandFrame.tsx", import.meta.url), "utf8");
  assert.match(src, /state\.kind !== "preview"[\s\S]*demoNote=\{null\}[\s\S]*<LiveCommand/);
});

test("calendar grouping by Berlin day: all-day first, multi-day timed events on each day, DST-safe", async () => {
  const { byDay, berlinDate, sinceText } = await import("../apps/web/lib/live/google-client.ts");
  const ev = (id: string, s: string, e: string) => ({ id, title: id, location: null, allDay: false, date: null, startsAt: s, endsAt: e, source: "google_calendar" });
  const days = byDay([
    ev("late", "2026-11-24T22:30:00Z", "2026-11-24T23:30:00Z"), // 23:30 Berlin on the 24th... ends 00:30 on the 25th
    ev("morning", "2026-11-24T07:00:00Z", "2026-11-24T08:00:00Z"),
    { id: "holiday", title: "Ferien", location: null, allDay: true, date: "2026-11-24", startsAt: null, endsAt: null, source: "google_calendar" }
  ], "2026-11-24", 2);
  assert.deepEqual(days.map(d => [d.day, d.events.map(e => e.id)]), [["2026-11-24", ["holiday", "morning", "late"]], ["2026-11-25", ["late"]]]);
  assert.equal(berlinDate("2026-03-28T23:30:00Z"), "2026-03-29", "Berlin date after midnight");
  assert.equal(sinceText(null), "noch nie");
  assert.equal(sinceText(new Date(Date.now() - 5 * 60000).toISOString()), "vor 5 Min.");
});

test("quick entry: writes only through the 0006 RPCs, never direct table writes from the browser", () => {
  const src = readFileSync(new URL("../apps/web/lib/live/entries.ts", import.meta.url), "utf8");
  for (const fn of ["add_event", "add_task", "delete_event", "delete_task", "set_task_done"]) assert.match(src, new RegExp(`"${fn}"`));
  assert.doesNotMatch(src, /\.(insert|update|upsert|delete)\(/, "no direct table writes");
  const ui = readFileSync(new URL("../apps/web/components/live/QuickAdd.tsx", import.meta.url), "utf8");
  assert.match(ui, /disabled=\{!!problems\.length \|\| busy\}/, "nothing is saved while the preview has open problems");
  assert.match(ui, /Rückgängig/, "every quick entry can be undone right away");
});

test("pairing links carry the one-time code only in the URL fragment and are parsed strictly", async () => {
  const { pairingLink, readPairingCode } = await import("../apps/web/lib/live/pairing-client.ts");
  const link = pairingLink("https://familyos.example", "", "AbC_def-1234567890123456789012");
  assert.equal(link, "https://familyos.example/verbinden/#code=AbC_def-1234567890123456789012");
  assert.equal(readPairingCode(new URL(link).hash), "AbC_def-1234567890123456789012");
  assert.equal(readPairingCode("#code=<x>"), null);
  assert.equal(readPairingCode("#code=kurz"), null);
});

test("typed child-device ticket: forgiving input, strict alphabet", async () => {
  const { normaliseTypedCode, readPairingCode } = await import("../apps/web/lib/live/pairing-client.ts");
  assert.equal(normaliseTypedCode("k7p4 m2qx"), "K7P4-M2QX");
  assert.equal(normaliseTypedCode("K7P4-M2QX"), "K7P4-M2QX");
  assert.equal(normaliseTypedCode("K7P4-M2Q0"), null, "0/O/1/I never occur in codes");
  assert.equal(normaliseTypedCode("K7P4"), null);
  assert.equal(readPairingCode("#code=K7P4-M2QX"), "K7P4-M2QX");
  assert.equal(readPairingCode("#code=" + "a".repeat(32)), "a".repeat(32), "old long tickets still work");
});
