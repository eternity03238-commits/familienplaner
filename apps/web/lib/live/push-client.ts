"use client";
/** Switching reminders on for this device (ADR-0010). iPhone: only works when familyOS was added to the home screen. */
import { getSupabase } from "../supabase/browser.ts";

export type PushStatus = "unsupported" | "needs_install" | "denied" | "off" | "on" | "not_configured";

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const b64ToBytes = (s: string) => { const b = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")); return Uint8Array.from(b, c => c.charCodeAt(0)); };

async function token() { return (await getSupabase()?.auth.getSession())?.data.session?.access_token ?? null; }

/** What this device reports; shown in the "Erinnerungen" card so a screenshot is enough to diagnose. */
export interface PushDiag { ios: boolean; homeScreen: boolean; serviceWorker: boolean; pushApi: boolean; permission: string }
export function pushDiag(): PushDiag {
  return {
    ios: isIos(), homeScreen: standalone(),
    serviceWorker: "serviceWorker" in navigator, pushApi: "PushManager" in window,
    permission: "Notification" in window ? Notification.permission : "fehlt"
  };
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> { return Promise.race([p, new Promise<T>(r => setTimeout(() => r(fallback), ms))]); }

export async function pushStatus(): Promise<PushStatus> {
  try {
    if (typeof window === "undefined") return "unsupported";
    const d = pushDiag();
    if (d.ios && !d.homeScreen) return "needs_install";
    if (!d.serviceWorker || !d.pushApi || d.permission === "fehlt") return "unsupported";
    if (d.permission === "denied") return "denied";
    const reg = await withTimeout(navigator.serviceWorker.getRegistration("/"), 3000, undefined);
    const sub = reg ? await withTimeout(reg.pushManager.getSubscription(), 3000, null) : null;
    return sub && d.permission === "granted" ? "on" : "off";
  } catch { return "off"; }
}

/** Registers the service worker early (on opening the card), so the tap only has to ask and subscribe. */
export function prepareServiceWorker(): void {
  try { if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {}); } catch { /* ignore */ }
}

/**
 * Must run from a tap. iOS only shows the permission prompt when requestPermission() is called right inside the tap,
 * before any network wait — so it is the very first thing here (it used to come after fetching the key, and iOS
 * silently dropped the prompt).
 */
export async function enablePush(): Promise<{ ok: true } | { ok: false; message: string; status?: PushStatus }> {
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") return { ok: false, message: permission === "denied"
    ? "Mitteilungen wurden abgelehnt. Auf dem iPhone: Einstellungen → Mitteilungen → familyOS → Mitteilungen erlauben."
    : "Die Frage nach der Erlaubnis wurde geschlossen. Bitte noch einmal auf „Einschalten“ tippen und „Erlauben“ wählen.", status: permission === "denied" ? "denied" : undefined };
  const keyRes = await fetch("/api/push/key").catch(() => null);
  if (!keyRes?.ok) {
    const info = await keyRes?.json().catch(() => null) as { problems?: string[]; environment?: string } | null;
    const detail = info?.problems?.length ? ` In Vercel (${info.environment === "preview" ? "Preview" : info.environment ?? "?"}): ${info.problems.join("; ")}.` : "";
    return { ok: false, message: `Mitteilungen sind auf dem Server noch nicht eingerichtet.${detail}`, status: "not_configured" };
  }
  const { publicKey } = await keyRes.json() as { publicKey: string };
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    const key = b64ToBytes(publicKey);
    let sub = await reg.pushManager.getSubscription();
    // Keys were replaced in Vercel: an old subscription is bound to the old key and would be rejected.
    const old = sub?.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    if (sub && (!old || old.length !== key.length || old.some((v, i) => v !== key[i]))) { await sub.unsubscribe().catch(() => {}); sub = null; }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
    const { error } = await getSupabase()!.rpc("save_push_subscription", { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
    if (error) return { ok: false, message: "Das Gerät konnte nicht gespeichert werden. Bitte noch einmal versuchen." };
    return { ok: true };
  } catch (e) { return { ok: false, message: `Mitteilungen konnten nicht eingeschaltet werden (${(e as Error)?.name ?? "Fehler"}). Bitte noch einmal versuchen.` }; }
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await getSupabase()?.rpc("delete_push_subscription", { p_endpoint: sub.endpoint });
  await sub.unsubscribe().catch(() => {});
}

export async function sendTest(): Promise<string | null> {
  const t = await token();
  if (!t) return "Bitte neu anmelden.";
  const res = await fetch("/api/push/test", { method: "POST", headers: { authorization: `Bearer ${t}` } }).catch(() => null);
  if (!res) return "Keine Verbindung.";
  if (res.ok) return null;
  return ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Das hat nicht geklappt.";
}

/** Fire-and-forget after a child sent a request to a parent. */
export async function notifyRequest(taskId: string): Promise<void> {
  const t = await token();
  if (!t) return;
  await fetch("/api/push/request", { method: "POST", headers: { authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify({ task: taskId }) }).catch(() => {});
}
