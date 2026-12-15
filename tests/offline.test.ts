/** Offline-Start (6.12.2026): only a child device keeps its own tasks (no free text); service worker never caches data. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const mem = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };

const fam = (me: "kid" | "mum") => ({ familyId: "f", familyName: "Test", members: [
  { personId: "kid", name: "Kind", role: "child" as const, isMe: me === "kid" }, { personId: "mum", name: "Mama", role: "adult" as const, isMe: me === "mum" }] });
const task = (o: Record<string, unknown>) => ({ id: "t", childId: "kid", title: "Mathe", dueOn: "2026-12-07", done: false, seriesId: null, recurrence: null, createdBy: null, byChild: false,
  planEventId: null, subject: null, parentTaskId: null, source: "manual", kind: null, doneAt: null, details: "Langer Text aus dem Heft", ...o });

test("offline copy: child device keeps only its own tasks without free text; parents keep nothing; cleared on sign-out", async () => {
  const c = await import("../apps/web/lib/live/offline-cache.ts");
  mem.clear();
  c.saveFamily("u-mum", fam("mum")); c.saveTasks([task({})]);
  assert.equal(c.offlineFamily("u-mum"), null, "a parent device stores nothing");
  c.saveFamily("u-kid", fam("kid"));
  c.saveTasks([task({ id: "a" }), task({ id: "b", childId: "mum", title: "Elternbrief" })]);
  const t = c.offlineTasks()!;
  assert.deepEqual(t.map(x => x.id), ["a"], "only the child's own tasks");
  assert.equal(t[0].details, null, "no free text");
  assert.equal(c.offlineFamily("u-other"), null, "another account on the same device gets nothing");
  assert.equal(c.offlineFamily("u-kid")!.members.length, 2);
  c.saveFamily("u-kid", fam("kid"));
  assert.equal(c.offlineTasks()!.length, 1, "refreshing the family keeps the tasks of the same account");
  const raw = JSON.parse(mem.get("familyos.offline.v1")!); raw.savedAt -= 8 * 86_400_000; mem.set("familyos.offline.v1", JSON.stringify(raw));
  assert.equal(c.offlineTasks(), null, "older than 7 days: gone");
  c.saveFamily("u-kid", fam("kid")); c.clearOffline();
  assert.equal(mem.has("familyos.offline.v1"), false);
});

test("service worker caches page shells and static files of the child view only – never data", () => {
  const self: Record<string, unknown> = { location: { origin: "https://app.test" }, addEventListener: () => {} };
  vm.runInNewContext(readFileSync("apps/web/public/sw.js", "utf8"), { self, URL, caches: {}, fetch: () => {} });
  const decide = self.__fosDecide as (r: { method: string; url: string }) => string;
  const d = (url: string, method = "GET") => decide({ method, url });
  assert.equal(d("https://app.test/explore"), "page");
  assert.equal(d("https://app.test/explore/schule?_rsc=1"), "page");
  assert.equal(d("https://app.test/_next/static/chunks/a.js"), "static");
  assert.equal(d("https://app.test/learning-coach/focus.webp"), "static");
  assert.equal(d("https://app.test/command"), "pass", "parents' pages are not cached");
  assert.equal(d("https://app.test/api/ai/coach"), "pass");
  assert.equal(d("https://app.test/explore", "POST"), "pass");
  assert.equal(d("https://xyz.supabase.co/rest/v1/tasks"), "pass", "no data from Supabase");
  assert.equal(d("https://app.test/explore-evil"), "pass");
});
