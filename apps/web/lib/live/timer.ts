"use client";
/**
 * Focus timer for one task on the child's device (Sprint 2). Kept in localStorage as an end time, so it keeps
 * running while the app is in the background or closed; on return the bar shows the right rest or "Zeit um".
 * No server: iOS web apps cannot schedule local notifications, so the end is signalled in the app (sound, vibration
 * where supported). A push at the end would need a per-minute server job (planned, see docs/sprint2).
 */
import { useEffect, useState, useSyncExternalStore } from "react";

export interface TimerState { taskId: string; title: string; minutes: number; endsAt: number | null; pausedLeftMs: number | null }
const KEY = "familyos.timer.v1", EVENT = "familyos:timer";
const read = (): TimerState | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; } };
let cacheRaw: string | null = null, cache: TimerState | null = null;
const snapshot = () => { let raw: string | null = null; try { raw = localStorage.getItem(KEY); } catch { /* off */ } if (raw !== cacheRaw) { cacheRaw = raw; cache = read(); } return cache; };
const write = (t: TimerState | null) => { try { if (t) localStorage.setItem(KEY, JSON.stringify(t)); else localStorage.removeItem(KEY); } catch { /* off */ } window.dispatchEvent(new Event(EVENT)); };
const subscribe = (fn: () => void) => { window.addEventListener(EVENT, fn); window.addEventListener("storage", fn); return () => { window.removeEventListener(EVENT, fn); window.removeEventListener("storage", fn); }; };

/** Pure: milliseconds left (never below 0). */
export const leftMs = (t: TimerState, now: number) => Math.max(0, t.pausedLeftMs ?? ((t.endsAt ?? now) - now));
/** Pure: suggested minutes for a task title (learning and project steps take a bit longer). */
export const suggestMinutes = (title: string) => /üben|lernen|probetest|gliederung|gestalten|vortrag|lesen/i.test(title) ? 20 : 15;
export const formatLeft = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export const startTimer = (taskId: string, title: string, minutes: number) => write({ taskId, title, minutes, endsAt: Date.now() + minutes * 60_000, pausedLeftMs: null });
export const pauseTimer = (t: TimerState) => write({ ...t, pausedLeftMs: leftMs(t, Date.now()), endsAt: null });
export const resumeTimer = (t: TimerState) => write({ ...t, endsAt: Date.now() + (t.pausedLeftMs ?? 0), pausedLeftMs: null });
export const addMinutes = (t: TimerState, m: number) => write({ ...t, minutes: t.minutes + m, endsAt: Date.now() + m * 60_000, pausedLeftMs: null });
export const stopTimer = () => write(null);

/** The running timer and a ticking clock (1 s) while one exists. */
export function useTimer() {
  const t = useSyncExternalStore(subscribe, snapshot, () => null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!t) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    const vis = () => setNow(Date.now());
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", vis); };
  }, [t]);
  // Keep the screen on while counting (Screen Wake Lock; silently skipped where unsupported).
  useEffect(() => {
    if (!t || t.pausedLeftMs !== null) return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (k: "screen") => Promise<{ release: () => Promise<void> }> } };
    void nav.wakeLock?.request("screen").then(l => { lock = l; }).catch(() => undefined);
    return () => { void lock?.release().catch(() => undefined); };
  }, [t]);
  return { timer: t, left: t ? leftMs(t, now) : 0 };
}

/** Short three-note chime with Web Audio (works while the app is open) plus vibration where available. */
export function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    [660, 880, 990].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      const at = ctx.currentTime + i * 0.25;
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.3, at + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
      o.start(at); o.stop(at + 0.25);
    });
  } catch { /* no audio */ }
  try { navigator.vibrate?.([200, 100, 200]); } catch { /* none */ }
}
