"use client";
/** Switching reminders on for this device (ADR-0010). iPhone: only works when familyOS was added to the home screen. */
import { getSupabase } from "../supabase/browser.ts";

export type PushStatus = "unsupported" | "needs_install" | "denied" | "off" | "on" | "not_configured";

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const b64ToBytes = (s: string) => { const b = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")); return Uint8Array.from(b, c => c.charCodeAt(0)); };

async function token() { return (await getSupabase()?.auth.getSession())?.data.session?.access_token ?? null; }

export async function pushStatus(): Promise<PushStatus> {
  if (typeof window === "undefined") return "unsupported";
  if (isIos() && !standalone()) return "needs_install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

/** Must run from a tap (iOS asks for permission only then). */
export async function enablePush(): Promise<{ ok: true } | { ok: false; message: string; status?: PushStatus }> {
  const keyRes = await fetch("/api/push/key").catch(() => null);
  if (!keyRes?.ok) return { ok: false, message: "Mitteilungen sind noch nicht eingerichtet.", status: "not_configured" };
  const { publicKey } = await keyRes.json() as { publicKey: string };
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { ok: false, message: "Ohne Erlaubnis kann familyOS keine Erinnerungen schicken. Du kannst sie in den iPhone-Einstellungen unter Mitteilungen → familyOS erlauben.", status: "denied" };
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
  } catch { return { ok: false, message: "Mitteilungen konnten nicht eingeschaltet werden. Bitte noch einmal versuchen." }; }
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
