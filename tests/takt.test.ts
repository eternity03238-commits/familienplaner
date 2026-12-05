import test from "node:test";
import assert from "node:assert/strict";
import { familyColors, taktStreak } from "../apps/web/lib/live/takt.ts";

test("person colours: adults violet/tangerine, kids their look, never twice", () => {
  const m = [{ personId: "k", role: "adult" }, { personId: "p", role: "adult" }, { personId: "f", role: "child" }, { personId: "l", role: "child" }];
  assert.deepEqual(familyColors(m, { f: "sunset", l: "explorer" }), { k: "violet", p: "tangerine", f: "coral", l: "lilac" });
  assert.deepEqual(familyColors(m, {}), { k: "violet", p: "tangerine", f: "coral", l: "lilac" });
  const c = familyColors(m, { f: "tech", l: "tech" });
  assert.deepEqual([c.f, c.l], ["coral", "lilac"], "only the four colours of the original icon");
  assert.deepEqual(familyColors(m, { f: "explorer", l: "sunset" }), { k: "violet", p: "tangerine", f: "lilac", l: "coral" });
});

test("Takt-Tage: consecutive days with nothing open; empty days don't break; today counts once finished", () => {
  const T = (dueOn: string, done: boolean) => ({ dueOn, done });
  assert.equal(taktStreak([T("2026-12-04", true), T("2026-12-03", true), T("2026-12-01", true), T("2026-11-30", false)], "2026-12-05"), 3);
  assert.equal(taktStreak([T("2026-12-05", true), T("2026-12-04", true)], "2026-12-05"), 2);
  assert.equal(taktStreak([T("2026-12-05", false), T("2026-12-04", true)], "2026-12-05"), 1, "open today does not break yesterday's run");
  assert.equal(taktStreak([T("2026-12-04", false)], "2026-12-05"), 0);
});

test("with one adult the first child still gets coral (not tangerine)", () => {
  assert.deepEqual(familyColors([{ personId: "k", role: "adult" }, { personId: "f", role: "child" }, { personId: "l", role: "child" }], { f: "tech", l: "explorer" }),
    { f: "coral", l: "lilac", k: "violet" });
});
