import test from "node:test";
import assert from "node:assert/strict";
import { parentView } from "../apps/web/lib/live/parent-tasks.ts";

const T = (id: string, title: string, dueOn: string | null, x: object = {}) => ({ id, title, dueOn, done: false, seriesId: null, ...x });
const TODAY = "2026-12-07";

test("parents see today done (with time) and open; routines folded per series; school by date", () => {
  const tasks = [
    T("r1", "Ranzen packen", "2026-12-06", { seriesId: "s", recurrence: "schoolnights", done: true, doneAt: "2026-12-06T18:00:00Z" }),
    T("r2", "Ranzen packen", "2026-12-07", { seriesId: "s", recurrence: "schoolnights" }),
    T("r3", "Ranzen packen", "2026-12-08", { seriesId: "s", recurrence: "schoolnights" }),
    T("h1", "Mathe S. 34", "2026-12-07", { source: "beste_schule", done: true, doneAt: "2026-12-07T14:42:00Z" }),
    T("h2", "Englisch: Vokabeln", "2026-12-09", { source: "beste_schule" })
  ];
  const v = parentView(tasks, TODAY);
  assert.deepEqual(v.doneToday.map(t => t.id), ["h1"]);
  assert.deepEqual(v.openToday.map(t => t.id), ["r2"]);
  assert.deepEqual(v.school.map(t => t.id), ["h2"], "routine occurrences never in the school list");
  assert.equal(v.routines.length, 1);
  assert.deepEqual([v.routines[0].rule, v.routines[0].today?.id, v.routines[0].weekDone, v.routines[0].weekTotal], ["schoolnights", "r2", 1, 2]);
  assert.deepEqual(v.doneWeek.map(t => t.id), ["h1", "r1"]);
});

test("parents: missed routines leave 'today' and show under 'nicht geschafft' (7 days)", () => {
  const v = parentView([
    T("old", "Dehnübungen", "2026-12-06", { seriesId: "s", recurrence: "daily" }),
    T("now", "Dehnübungen", "2026-12-07", { seriesId: "s", recurrence: "daily" }),
    T("hw", "Mathe S. 34", "2026-12-05", { source: "beste_schule" }),
    T("ancient", "Lesen", "2026-11-20", { seriesId: "s2", recurrence: "daily" })
  ], TODAY);
  assert.deepEqual(v.openToday.map(t => t.id).sort(), ["hw", "now"]);
  assert.deepEqual(v.missed.map(t => t.id), ["old", "hw"]);
});
