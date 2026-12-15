import "server-only";
/**
 * beste.schule (ADR-0011): OAuth authorization code + PKCE (public client, no secret), token refresh, and the
 * two read calls we need. Tokens and journal contents are never logged; only status codes.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { mapLessons, pickStudent } from "../beste/map.ts";
import type { BesteEnv } from "./env.ts";
import { challengeFor } from "./google.ts";

const BASE = "https://beste.schule";
export class BesteError extends Error { constructor(public code: string, public reconnect = false) { super(code); } }

export const besteRedirect = (origin: string) => `${origin}/api/beste/callback`;
export function besteAuthUrl(b: BesteEnv, origin: string, state: string, verifier: string) {
  const u = new URL(`${BASE}/oauth/authorize`);
  u.search = new URLSearchParams({ client_id: b.clientId, redirect_uri: besteRedirect(origin), response_type: "code", scope: "", state,
    code_challenge: challengeFor(verifier), code_challenge_method: "S256" }).toString();
  return u.toString();
}

const Tokens = z.object({ access_token: z.string().min(10), refresh_token: z.string().optional(), expires_in: z.number().optional() });
export interface StoredTokens { access_token: string; refresh_token?: string; expires_at?: number }

async function tokenCall(params: Record<string, string>): Promise<StoredTokens> {
  const res = await fetch(`${BASE}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: new URLSearchParams(params) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { console.error("[familyos] beste token call failed", { status: res.status }); throw new BesteError(`token_${res.status}`, res.status === 400 || res.status === 401); }
  const t = Tokens.parse(body);
  return { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_in ? Date.now() + t.expires_in * 1000 : undefined };
}
export const besteExchange = (b: BesteEnv, origin: string, code: string, verifier: string) =>
  tokenCall({ grant_type: "authorization_code", client_id: b.clientId, redirect_uri: besteRedirect(origin), code, code_verifier: verifier });

async function api(token: string, path: string): Promise<unknown> {
  const res = await fetch(`${BASE}/api/${path}`, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
  if (res.status === 401) throw new BesteError("unauthorized", true);
  if (!res.ok) { console.error("[familyos] beste api failed", { status: res.status }); throw new BesteError(`http_${res.status}`); }
  return res.json();
}
export async function besteAccount(token: string): Promise<string> {
  const me = await api(token, "me") as { data?: { username?: string } };
  return me.data?.username ?? "beste.schule";
}

/** Window: one week back (homework given last week, due now) to four weeks ahead. */
const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(d);
export function besteWindow(now = new Date()) {
  return { today: day(now), from: day(new Date(now.getTime() - 7 * 86_400_000)), to: day(new Date(now.getTime() + 28 * 86_400_000)) };
}

export interface BesteConn { connection_id: string; child_name: string; tokens: StoredTokens }

/** Refreshes tokens if needed, reads the child's journal, applies homework/exams. No silent failures. */
export async function syncBeste(admin: SupabaseClient, b: BesteEnv, c: BesteConn): Promise<{ ok: boolean; items?: number; reconnect?: boolean }> {
  try {
    let tokens = c.tokens;
    if (tokens.expires_at && tokens.expires_at < Date.now() + 60_000 && tokens.refresh_token) {
      tokens = await tokenCall({ grant_type: "refresh_token", client_id: b.clientId, refresh_token: tokens.refresh_token });
      if (!tokens.refresh_token) tokens.refresh_token = c.tokens.refresh_token;
      const r = await admin.rpc("srv_update_beste_tokens", { p_connection: c.connection_id, p_tokens: tokens });
      if (r.error) throw new BesteError("db_write_failed");
    }
    const students = ((await api(tokens.access_token, "students")) as { data?: { id: number; forename?: string; nickname?: string }[] }).data ?? [];
    const student = pickStudent(students, c.child_name);
    if (!student) throw new BesteError("student_not_found");
    const { today, from, to } = besteWindow();
    const q = new URLSearchParams({ interpolate: "true", include: "notes.type", "filter[range]": `${from},${to}`, "filter[student]": student });
    const lessons = ((await api(tokens.access_token, `journal/lessons?${q}`)) as { data?: unknown[] }).data ?? [];
    const items = mapLessons(lessons, today);
    const { data, error } = await admin.rpc("srv_apply_beste_items", { p_connection: c.connection_id, p_from: today, p_to: to, p_items: items });
    if (error) throw new BesteError("db_write_failed");
    return { ok: true, items: Number(data) };
  } catch (e) {
    const err = e instanceof BesteError ? e : new BesteError("unexpected");
    await admin.rpc("srv_mark_sync_failed", { p_connection: c.connection_id, p_error: err.code, p_reauth: err.reconnect });
    return { ok: false, reconnect: err.reconnect };
  }
}
