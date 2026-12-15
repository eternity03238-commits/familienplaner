"use client";
/**
 * Focus timer for one task on the child's device (Sprint 2). Kept in localStorage as an end time, so it keeps
 * running while the app is in the background or closed; on return the bar shows the right rest or "Zeit um".
 * In the app the end is signalled by sound (three chimes) and vibration; in addition the server sends a push
 * notification at the end time (migration 0019, one-minute tick), so the alarm also arrives in the background.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { getSupabase } from "../supabase/browser.ts";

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

/** Server alarm (push at the end, also in the background). Best effort: the in-app alarm works without it. */
function serverAlarm(t: TimerState | null) {
  const sb = getSupabase();
  if (!sb) return;
  const left = t && t.endsAt ? Math.round((t.endsAt - Date.now()) / 1000) : 0;
  void (t && left > 0
    ? sb.rpc("set_timer_alarm", { p_task: /^[0-9a-f-]{36}$/.test(t.taskId) ? t.taskId : null, p_title: t.title, p_seconds: Math.min(7200, left) })
    : sb.rpc("cancel_timer_alarm")).then(() => undefined, () => undefined);
}
const set = (t: TimerState | null) => { write(t); serverAlarm(t); };

export const startTimer = (taskId: string, title: string, minutes: number) => { primeAudio(); set({ taskId, title, minutes, endsAt: Date.now() + minutes * 60_000, pausedLeftMs: null }); };
export const pauseTimer = (t: TimerState) => set({ ...t, pausedLeftMs: leftMs(t, Date.now()), endsAt: null });
export const resumeTimer = (t: TimerState) => { primeAudio(); set({ ...t, endsAt: Date.now() + (t.pausedLeftMs ?? 0), pausedLeftMs: null }); };
export const addMinutes = (t: TimerState, m: number) => { primeAudio(); set({ ...t, minutes: t.minutes + m, endsAt: Date.now() + m * 60_000, pausedLeftMs: null }); };
export const stopTimer = () => set(null);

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

/**
 * Sound that is heard on a muted iPhone while the app is open: iOS mutes "ambient" web audio with the ring/silent
 * switch, but not media playback. So (1) ask for the playback audio session where Safari offers it and (2) play the
 * chime through an <audio> element, unlocked by the start tap. A push notification (app closed) still follows the
 * phone's own sound settings – that is iOS's rule for every web app.
 */
let audio: AudioContext | null = null;
let media: HTMLAudioElement | null = null;

function chimeWav(): string {
  const rate = 22050, notes = [660, 880, 990], round = 0.75, rounds = 3, len = Math.round(rate * round * rounds);
  const data = new Int16Array(len);
  for (let r = 0; r < rounds; r++) notes.forEach((f, i) => {
    const start = Math.round(rate * (r * round + i * 0.22)), dur = Math.round(rate * 0.24);
    for (let k = 0; k < dur && start + k < len; k++) {
      const env = Math.min(1, k / (rate * 0.02)) * Math.exp(-k / (rate * 0.09));
      data[start + k] += Math.round(Math.sin((2 * Math.PI * f * k) / rate) * env * 12000);
    }
  });
  const buf = new ArrayBuffer(44 + len * 2), v = new DataView(buf);
  const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + len * 2, true); str(8, "WAVE"); str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, len * 2, true); new Int16Array(buf, 44).set(data);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}

/** Call from the tap that starts a timer: unlocks both sound paths for later. */
export function primeAudio() {
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
  } catch { /* not offered */ }
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audio ??= new Ctx();
    void audio.resume();
  } catch { /* no audio */ }
  try {
    if (!media) { media = new Audio(chimeWav()); media.preload = "auto"; }
    const m = media; m.muted = true;
    void m.play().then(() => { m.pause(); m.currentTime = 0; m.muted = false; }, () => { m.muted = false; });
  } catch { /* no media */ }
}

/** Alarm: the chime as media playback (heard on a muted iPhone), Web Audio as fallback, vibration where offered. */
export function chime() {
  let played = false;
  try { if (media) { media.currentTime = 0; media.muted = false; void media.play(); played = true; } } catch { /* fall back */ }
  if (!played) try {
    primeAudio();
    const ctx = audio!;
    void ctx.resume();
    [0, 0.75, 1.5].flatMap(r => [660, 880, 990].map((f, i) => [f, r + i * 0.22] as const)).forEach(([f, off]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      const at = ctx.currentTime + off;
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.3, at + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
      o.start(at); o.stop(at + 0.25);
    });
  } catch { /* no audio */ }
  try { navigator.vibrate?.([300, 150, 300, 150, 300]); } catch { /* none */ }
}
