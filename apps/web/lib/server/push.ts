import "server-only";
/** Sends Web Push messages to all devices of one person (ADR-0010). Logs status codes only, never endpoints. */
import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PushEnv } from "./env.ts";

export interface PushMessage { title: string; body: string; url: string; tag?: string }

export interface SendResult { sent: number; failed: number; devices: number; statuses: number[]; lookupFailed?: boolean }

export async function sendTo(admin: SupabaseClient, env: PushEnv, person: string, msg: PushMessage): Promise<SendResult> {
  const { data, error } = await admin.rpc("srv_push_targets", { p_person: person });
  if (error) { console.error("[familyos] push targets failed", { code: error.code }); return { sent: 0, failed: 0, devices: 0, statuses: [], lookupFailed: true }; }
  const statuses: number[] = [];
  const payload = JSON.stringify({ title: msg.title.slice(0, 80), body: msg.body.slice(0, 300), url: msg.url, tag: msg.tag });
  let sent = 0, failed = 0;
  for (const t of (data ?? []) as { endpoint: string; p256dh: string; auth: string }[]) {
    try {
      await webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, payload,
        { vapidDetails: { subject: env.subject, publicKey: env.publicKey, privateKey: env.privateKey }, TTL: 12 * 3600, urgency: "normal", timeout: 8000 });
      sent++;
      await admin.rpc("srv_push_result", { p_endpoint: t.endpoint, p_ok: true, p_gone: false });
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      failed++; statuses.push(status ?? 0);
      console.error("[familyos] push send failed", { status });
      await admin.rpc("srv_push_result", { p_endpoint: t.endpoint, p_ok: false, p_gone: status === 404 || status === 410 });
    }
  }
  return { sent, failed, devices: (data ?? []).length, statuses };
}
