"use client";
/**
 * Lerncoach on the device: the journey is saved locally after every action (works offline, survives a reload);
 * the AI is optional – every call may fail and the caller then uses prepared help.
 */
import { useCallback, useEffect, useState } from "react";
import { useViewAs } from "./view-as.ts";
import { learning } from "@familyos/planning";
import { getSupabase } from "../supabase/browser.ts";

type Journey = learning.Journey;
type JourneyEvent = learning.JourneyEvent;
const KEY = (taskId: string) => `familyos.journey.v1.${taskId}`;

function load(taskId: string): Journey | null {
  try { const j = JSON.parse(localStorage.getItem(KEY(taskId)) ?? "null") as Journey | null; return j && j.v === 1 && j.taskId === taskId ? j : null; } catch { return null; }
}
function save(j: Journey) { try { localStorage.setItem(KEY(j.taskId), JSON.stringify(j)); } catch { /* storage full or blocked: the journey still runs in memory */ } queueSync(j); }

/* Kinderansicht für Eltern (view-as.ts): der Lernstand kommt aus learning_overview (Elternrecht, ohne Selbsteinschätzung),
   nie aus dem Gerät der Eltern, und es wird nichts gespeichert. */
interface OverviewRow { child_person_id: string; task_id: string; method_id: string; state: string; steps_total: number; steps_done: number; steps_skipped: number;
  checked_correct: number; checked_total: number; asked_parent: boolean; active_minutes: number; updated_at: string }
async function overviewOf(child: string): Promise<ServerRow[] | null> {
  const sb = getSupabase(); if (!sb) return null;
  const { data, error } = await sb.rpc("learning_overview");
  if (error || !Array.isArray(data)) return null;
  return (data as OverviewRow[]).filter(r => r.child_person_id === child)
    .map(r => ({ ...r, self_before: null, self_after: null, client_updated_at: r.updated_at }));
}

/* ---- Server copy (migration 0030). The device stays primary; the server gets a compact snapshot when online.
   Snapshots are stamped with the journey's own updatedAt, so a late or repeated send never overwrites newer data. */
const PENDING = "familyos.journey.pending.v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const timers = new Map<string, ReturnType<typeof setTimeout>>();
function pending(): string[] { try { return (JSON.parse(localStorage.getItem(PENDING) ?? "[]") as string[]).filter(x => UUID.test(x)).slice(0, 50); } catch { return []; } }
function setPending(ids: string[]) { try { localStorage.setItem(PENDING, JSON.stringify([...new Set(ids)].slice(0, 50))); } catch { /* ignore */ } }

/** The snapshot parents may see – plus the self-check, which the server keeps private to the child. */
export function journeySnapshot(j: Journey) {
  const done = j.steps.filter(s => s.state === "done").length, skipped = j.steps.filter(s => s.state === "skipped").length;
  return {
    p_task: j.taskId, p_method: j.methodId.slice(0, 40), p_state: j.state,
    p_steps_total: j.steps.length, p_steps_done: done, p_steps_skipped: skipped,
    p_checked_correct: Math.min(j.checked.correct, j.checked.total), p_checked_total: Math.min(j.checked.total, 500),
    p_asked_parent: j.askedParent, p_active_minutes: Math.min(600, Math.round(learning.activeMinutes(j, j.updatedAt))),
    p_self_before: j.selfBefore, p_self_after: j.selfAfter, p_client_at: new Date(j.updatedAt || Date.now()).toISOString(),
  };
}

async function pushOne(taskId: string): Promise<boolean> {
  const j = load(taskId); if (!j) return true; // nothing (left) to send
  const sb = getSupabase(); if (!sb) return false;
  const { error } = await sb.rpc("save_learning_journey", journeySnapshot(j));
  // 42501 = not a child account / not its task (e.g. a parent tried the coach): nothing to retry.
  return !error || error.code === "42501" || error.code === "23514" || error.code === "22023";
}

/** Send everything that is still waiting (after a reload or when the device comes back online). */
export async function flushJourneys() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  const left: string[] = [];
  for (const id of pending()) { try { if (!(await pushOne(id))) left.push(id); } catch { left.push(id); } }
  setPending(left);
}

function queueSync(j: Journey) {
  if (!UUID.test(j.taskId) || typeof window === "undefined") return;
  setPending([...pending(), j.taskId]);
  clearTimeout(timers.get(j.taskId));
  timers.set(j.taskId, setTimeout(() => { timers.delete(j.taskId); void flushJourneys(); }, 1500));
}
if (typeof window !== "undefined") { window.addEventListener("online", () => void flushJourneys()); setTimeout(() => void flushJourneys(), 3000); }
export function clearJourney(taskId: string) { try { localStorage.removeItem(KEY(taskId)); } catch { /* ignore */ } }
export function savedJourney(taskId: string): Journey | null { return typeof localStorage === "undefined" ? null : load(taskId); }

/** Step ids of a journey: the special paths have their own, every other method its registry steps. */
export function stepsFor(methodId: string, special: string | null): string[] {
  if (special === "fractions") return ["warmup", "try", "similar", "self"];
  if (special?.startsWith("moewenflug")) return ["open", "back"];
  const m = (learning.METHODS as Record<string, { steps: { id: string }[] } | undefined>)[methodId];
  return m?.steps.length ? m.steps.map(s => s.id) : ["s"];
}

interface ServerRow { task_id: string; method_id: string; state: string; steps_total: number; steps_done: number; steps_skipped: number; checked_correct: number; checked_total: number;
  asked_parent: boolean; active_minutes: number; self_before: learning.SelfCheck | null; self_after: learning.SelfCheck | null; client_updated_at: string }

/** Another device started this journey: rebuild it from the server copy (counts only), paused at the next open step. */
export function journeyFromServer(r: ServerRow, special: string | null): Journey | null {
  if (r.state === "completed" || r.state === "cancelled") return null;
  const ids = stepsFor(r.method_id, special);
  if (ids.length !== r.steps_total) return null; // the method changed in between: start fresh rather than guess
  const at = Date.parse(r.client_updated_at) || 0;
  const steps = ids.map((id, k) => ({ id, state: (k < r.steps_done ? "done" : k < r.steps_done + r.steps_skipped ? "skipped" : k === r.steps_done + r.steps_skipped ? "active" : "pending") as learning.StepState }));
  const index = Math.min(r.steps_done + r.steps_skipped, ids.length - 1);
  return { v: 1, id: `${r.task_id}:${at}`, taskId: r.task_id, methodId: r.method_id, special, state: "paused", steps, index, selfBefore: r.self_before, selfAfter: r.self_after,
    checked: { correct: r.checked_correct, total: r.checked_total }, helpLevel: 0, askedParent: r.asked_parent, activeMs: r.active_minutes * 60_000, runningSince: null, updatedAt: at };
}

/** Local, offline-first journey for one task. `start(method, steps)` begins (or restarts with another method).
 *  `specialFor` tells which special path a method takes for this task (needed to rebuild from the server copy). */
export function useJourney(taskId: string, specialFor: (methodId: string) => string | null = () => null) {
  const viewAs = useViewAs();
  const [j, setJ] = useState<Journey | null>(() => (viewAs || typeof localStorage === "undefined" ? null : load(taskId)));
  const [checked, setChecked] = useState<string | null>(null);
  useEffect(() => {
    if (!viewAs || checked === taskId || !UUID.test(taskId)) return;
    let alive = true;
    void overviewOf(viewAs).then(rows => {
      if (!alive) return;
      setChecked(taskId);
      const row = rows?.find(r => r.task_id === taskId);
      setJ(row ? journeyFromServer(row, specialFor(row.method_id)) : null);
    });
    return () => { alive = false; };
  }, [viewAs, checked, taskId, specialFor]);
  useEffect(() => {
    if (viewAs || j || checked === taskId || !UUID.test(taskId)) return;
    let alive = true;
    void (async () => {
      const sb = getSupabase(); if (!sb || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
      const { data } = await sb.rpc("my_learning_journeys");
      if (!alive) return;
      setChecked(taskId);
      const row = (data as ServerRow[] | null)?.find(r => r.task_id === taskId);
      const rebuilt = row ? journeyFromServer(row, specialFor(row.method_id)) : null;
      if (rebuilt && !load(taskId)) { try { localStorage.setItem(KEY(taskId), JSON.stringify(rebuilt)); } catch { /* memory only */ } setJ(rebuilt); }
    })();
    return () => { alive = false; };
  }, [viewAs, j, checked, taskId, specialFor]);
  // Another task: reload its saved journey (state update during render, not in an effect).
  const [forTask, setForTask] = useState(taskId);
  if (forTask !== taskId) { setForTask(taskId); setJ(viewAs || typeof localStorage === "undefined" ? null : load(taskId)); }
  const dispatch = useCallback((e: learning.JourneyAction) => setJ(cur => {
    if (!cur || viewAs) return cur;
    const next = learning.reduce(cur, { ...e, now: Date.now() } as JourneyEvent);
    save(next); return next;
  }), [viewAs]);
  const start = useCallback((methodId: string, stepIds: string[], special: string | null) => {
    if (viewAs) return;
    const now = Date.now();
    const fresh = learning.reduce(learning.newJourney(`${taskId}:${now}`, taskId, methodId, stepIds, special, now), { t: "start", now });
    save(fresh); setJ(fresh);
  }, [taskId, viewAs]);
  const reset = useCallback(() => { if (viewAs) return; clearJourney(taskId); setJ(null); }, [taskId, viewAs]);
  return { journey: j, dispatch, start, reset };
}

export type CoachAsk =
  | { action: "understand"; subject?: string | null; task: string; excerpt?: string | null; methods: string[] }
  | { action: "help"; subject?: string | null; step: string; attempt?: string | null; excerpt?: string | null; level: 0 | 1 | 2 }
  | { action: "next"; subject?: string | null; topic: string; progress: { stepsDone: number; stepsTotal: number; correct: number; checked: number }; offered: string[] };
export type CoachAnswer =
  | { action: "understand"; goal: string | null; firstStep: string | null; question: string | null }
  | { action: "help"; kind: "question" | "hint" | "example"; text: string }
  | { action: "next"; observed: string; suggestion: number };

/** Ask the coach; null when offline, not configured, over quota, slow or invalid – then use prepared help. */
export async function askCoach(q: CoachAsk): Promise<CoachAnswer | null> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null;
  const token = (await getSupabase()?.auth.getSession())?.data.session?.access_token;
  if (!token) return null;
  try {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 15_000);
    const res = await fetch("/api/ai/coach", { method: "POST", signal: ctrl.signal, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(q) });
    clearTimeout(t);
    if (!res.ok) return null;
    const a = await res.json() as CoachAnswer;
    return a && a.action === q.action ? a : null;
  } catch { return null; }
}

/** Möwenflug is linked only when its address is configured AND the entry contract was checked (flag). */
/* Eingeschaltet am 6.12.2026 (Freigabe Katharina): Möwenflug main enthält die Gegenstelle (Englisch-_5thclass#1).
   Per Umgebung abschaltbar mit NEXT_PUBLIC_MOEWENFLUG_ENABLED=0 oder umlenkbar mit NEXT_PUBLIC_MOEWENFLUG_URL. */
export const MOEWEN_URL = process.env.NEXT_PUBLIC_MOEWENFLUG_URL || "https://eternity03238-commits.github.io/Englisch-_5thclass/";
export const MOEWEN_ENABLED = process.env.NEXT_PUBLIC_MOEWENFLUG_ENABLED !== "0" && /^https:\/\//.test(MOEWEN_URL);

/* ---- Lernentwicklung: every journey this child has, from the device and (if signed in) the server copy. ---- */
const berlinDay = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));

export function localRecords(): learning.JourneyRecord[] {
  if (typeof localStorage === "undefined") return [];
  const out: learning.JourneyRecord[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k?.startsWith("familyos.journey.v1.")) continue;
    const j = load(k.slice("familyos.journey.v1.".length)); if (!j) continue;
    out.push({ taskId: j.taskId, methodId: j.methodId, state: j.state, day: berlinDay(j.updatedAt || Date.now()), askedParent: j.askedParent, checkedCorrect: j.checked.correct, checkedTotal: j.checked.total });
  }
  return out;
}

interface ServerJourney { task_id: string; method_id: string; state: string; asked_parent: boolean; checked_correct: number; checked_total: number; client_updated_at: string }

/** Merge by task: the newer change wins (same rule as the server). */
export function mergeRecords(local: learning.JourneyRecord[], server: ServerJourney[]): learning.JourneyRecord[] {
  const by = new Map(local.map(r => [r.taskId, r]));
  for (const s of server) {
    const r: learning.JourneyRecord = { taskId: s.task_id, methodId: s.method_id, state: s.state, day: berlinDay(Date.parse(s.client_updated_at)), askedParent: s.asked_parent, checkedCorrect: s.checked_correct, checkedTotal: s.checked_total };
    const cur = by.get(r.taskId);
    if (!cur || cur.day < r.day) by.set(r.taskId, r);
  }
  return [...by.values()];
}

export function useLearningRecords() {
  const viewAs = useViewAs();
  const [records, setRecords] = useState<learning.JourneyRecord[]>(() => (viewAs ? [] : localRecords()));
  useEffect(() => {
    let alive = true;
    if (viewAs) { void overviewOf(viewAs).then(rows => { if (alive && rows) setRecords(mergeRecords([], rows)); }); return () => { alive = false; }; }
    void (async () => {
      const sb = getSupabase(); if (!sb || (typeof navigator !== "undefined" && navigator.onLine === false)) return;
      const { data, error } = await sb.rpc("my_learning_journeys");
      if (alive && !error && Array.isArray(data)) setRecords(mergeRecords(localRecords(), data as ServerJourney[]));
    })();
    return () => { alive = false; };
  }, [viewAs]);
  return records;
}
