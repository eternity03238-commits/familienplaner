"use client";
/**
 * Lerncoach on the device: the journey is saved locally after every action (works offline, survives a reload);
 * the AI is optional – every call may fail and the caller then uses prepared help.
 */
import { useCallback, useState } from "react";
import { learning } from "@familyos/planning";
import { getSupabase } from "../supabase/browser.ts";

type Journey = learning.Journey;
type JourneyEvent = learning.JourneyEvent;
const KEY = (taskId: string) => `familyos.journey.v1.${taskId}`;

function load(taskId: string): Journey | null {
  try { const j = JSON.parse(localStorage.getItem(KEY(taskId)) ?? "null") as Journey | null; return j && j.v === 1 && j.taskId === taskId ? j : null; } catch { return null; }
}
function save(j: Journey) { try { localStorage.setItem(KEY(j.taskId), JSON.stringify(j)); } catch { /* storage full or blocked: the journey still runs in memory */ } }
export function clearJourney(taskId: string) { try { localStorage.removeItem(KEY(taskId)); } catch { /* ignore */ } }
export function savedJourney(taskId: string): Journey | null { return typeof localStorage === "undefined" ? null : load(taskId); }

/** Local, offline-first journey for one task. `start(method, steps)` begins (or restarts with another method). */
export function useJourney(taskId: string) {
  const [j, setJ] = useState<Journey | null>(() => (typeof localStorage === "undefined" ? null : load(taskId)));
  // Another task: reload its saved journey (state update during render, not in an effect).
  const [forTask, setForTask] = useState(taskId);
  if (forTask !== taskId) { setForTask(taskId); setJ(typeof localStorage === "undefined" ? null : load(taskId)); }
  const dispatch = useCallback((e: learning.JourneyAction) => setJ(cur => {
    if (!cur) return cur;
    const next = learning.reduce(cur, { ...e, now: Date.now() } as JourneyEvent);
    save(next); return next;
  }), []);
  const start = useCallback((methodId: string, stepIds: string[], special: string | null) => {
    const now = Date.now();
    const fresh = learning.reduce(learning.newJourney(`${taskId}:${now}`, taskId, methodId, stepIds, special, now), { t: "start", now });
    save(fresh); setJ(fresh);
  }, [taskId]);
  const reset = useCallback(() => { clearJourney(taskId); setJ(null); }, [taskId]);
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
export const MOEWEN_URL = process.env.NEXT_PUBLIC_MOEWENFLUG_URL ?? "";
export const MOEWEN_ENABLED = process.env.NEXT_PUBLIC_MOEWENFLUG_ENABLED === "1" && /^https:\/\//.test(MOEWEN_URL);
