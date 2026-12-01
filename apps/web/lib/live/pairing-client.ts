"use client";
/** Parent: create a one-time pairing code (RPC). Child device: redeem it through our server and keep the session. */
import { getSupabase } from "../supabase/browser.ts";
import { explain } from "../setup/backend.ts";

export async function createPairingCode(childId: string): Promise<{ ok: true; code: string } | { ok: false; message: string }> {
  const sb = getSupabase();
  if (!sb) return { ok: false, message: "Nicht verbunden." };
  const { data, error } = await sb.rpc("create_child_pairing_code", { p_child: childId });
  return error || typeof data !== "string" ? { ok: false, message: explain(error) } : { ok: true, code: data };
}

export const pairingLink = (origin: string, base: string, code: string) => `${origin}${base}/verbinden/#code=${encodeURIComponent(code)}`;
export function readPairingCode(hash: string): string | null {
  const m = /(?:^#|&)code=([A-Za-z0-9_-]{20,80}|[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4})(?:&|$)/.exec(hash);
  return m ? m[1] : null;
}

/** Typed ticket ("k7p4 m2qx", "K7P4M2QX") → "K7P4-M2QX", or null if it cannot be one. O→0/I→1 never occur in codes. */
export function normaliseTypedCode(input: string): string | null {
  const s = input.toUpperCase().replace(/[^0-9A-Z]/g, "");
  return /^[2-9A-HJ-NP-Z]{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4)}` : null;
}

export async function redeemOnThisDevice(code: string, label: string): Promise<{ ok: true; childName: string } | { ok: false; message: string }> {
  const sb = getSupabase();
  if (!sb) return { ok: false, message: "Nicht verbunden." };
  try {
    const res = await fetch("/api/pairing/redeem", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, label }) });
    const body = await res.json().catch(() => ({})) as { error?: string; childName?: string; accessToken?: string; refreshToken?: string };
    if (!res.ok || !body.accessToken || !body.refreshToken) return { ok: false, message: body.error ?? "Das hat nicht geklappt. Bitte noch einmal versuchen." };
    await sb.auth.signOut({ scope: "local" });
    const { error } = await sb.auth.setSession({ access_token: body.accessToken, refresh_token: body.refreshToken });
    if (error) return { ok: false, message: explain(error) };
    return { ok: true, childName: body.childName ?? "" };
  } catch { return { ok: false, message: "Keine Verbindung. Bitte Internet prüfen." }; }
}

export const deviceLabelGuess = () => {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  return /iPad/.test(ua) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android-Gerät" : "Gerät";
};
