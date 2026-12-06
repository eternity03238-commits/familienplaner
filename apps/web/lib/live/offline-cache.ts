/**
 * Offline-Start für Kindergeräte (Freigabe Katharina 6.12.2026: „nur Aufgaben der Kinder“).
 * Kept on a CHILD device only: the child's own tasks (title, due day, status, subject – no free text from the
 * homework diary) and the family's names and roles, which the app needs to draw anything. Nothing for parents'
 * devices, nothing about other people's tasks. Expires after 7 days; deleted on sign-out.
 */
import type { LiveFamily } from "./session.ts";

const KEY = "familyos.offline.v1";
const MAX_AGE = 7 * 86_400_000;

export interface OfflineTask {
  id: string; childId: string; title: string; dueOn: string | null; done: boolean; seriesId: string | null; recurrence: string | null;
  createdBy: string | null; byChild: boolean; planEventId: string | null; subject: string | null; parentTaskId: string | null;
  source: string; kind: string | null; doneAt: string | null; details: null;
}
interface Snapshot { v: 1; userId: string; savedAt: number; family: LiveFamily; tasks: OfflineTask[] }

const store = (): Storage | null => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };

/** Only a child device keeps a copy; a parent's device never does. */
export const isChildDevice = (family: LiveFamily) => family.members.find(m => m.isMe)?.role === "child";

function read(): Snapshot | null {
  const s = store(); if (!s) return null;
  try {
    const x = JSON.parse(s.getItem(KEY) ?? "null") as Snapshot | null;
    if (!x || x.v !== 1 || Date.now() - x.savedAt > MAX_AGE) return null;
    return x;
  } catch { return null; }
}

export function saveFamily(userId: string, family: LiveFamily) {
  const s = store(); if (!s) return;
  if (!isChildDevice(family)) { clearOffline(); return; }
  const cur = read();
  const keep = cur && cur.userId === userId ? cur.tasks : [];
  try { s.setItem(KEY, JSON.stringify({ v: 1, userId, savedAt: Date.now(), family, tasks: keep } satisfies Snapshot)); } catch { /* storage full: no offline copy */ }
}

/** Keep only the child's own tasks, without free text. */
export function saveTasks<T extends { childId: string }>(tasks: T[]) {
  const s = store(); const cur = read(); if (!s || !cur) return;
  const me = cur.family.members.find(m => m.isMe);
  if (!me || me.role !== "child") return;
  const mine = tasks.filter(t => t.childId === me.personId).slice(0, 300).map(t => {
    const x = t as unknown as OfflineTask;
    return { id: x.id, childId: x.childId, title: x.title, dueOn: x.dueOn, done: x.done, seriesId: x.seriesId, recurrence: x.recurrence, createdBy: x.createdBy,
      byChild: x.byChild, planEventId: x.planEventId, subject: x.subject, parentTaskId: x.parentTaskId, source: x.source, kind: x.kind, doneAt: x.doneAt, details: null };
  });
  try { s.setItem(KEY, JSON.stringify({ ...cur, savedAt: Date.now(), tasks: mine })); } catch { /* ignore */ }
}

export function offlineFamily(userId: string): LiveFamily | null { const x = read(); return x && x.userId === userId ? x.family : null; }
export function offlineTasks(): OfflineTask[] | null { return read()?.tasks ?? null; }
export function clearOffline() { try { store()?.removeItem(KEY); } catch { /* ignore */ } }
