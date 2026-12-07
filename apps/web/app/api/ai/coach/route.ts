/**
 * POST /api/ai/coach — Lerncoach (understand | help | next). Signed-in child or parent (Bearer token). The database
 * counts and caps the call with the user's own token (use_ai_photo_quota, shared AI quota), so RLS decides who it is.
 * Input and output are validated; nothing is stored here. On any failure the app keeps going with prepared help.
 */
import { createClient } from "@supabase/supabase-js";
import { CoachRequest, runCoach } from "@familyos/ai/coach";
import { json } from "../../../../lib/server/admin.ts";
import { serverEnv } from "../../../../lib/server/env.ts";

export const runtime = "nodejs";
export const maxDuration = 20;

export async function POST(req: Request): Promise<Response> {
  const env = serverEnv();
  if (!env?.anthropic || !env.publishableKey) return json(503, { code: "not_configured" });
  const token = /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return json(401, { code: "no_token" });
  if (Number(req.headers.get("content-length") ?? 0) > 20_000) return json(413, { code: "too_big" });
  let body: unknown;
  try { body = await req.json(); } catch { return json(400, { code: "bad_request" }); }
  const parsed = CoachRequest.safeParse(body);
  if (!parsed.success) return json(400, { code: "bad_request" });
  // Authorise before any processing: the user's own token, checked and counted by the database.
  const asUser = createClient(env.supabaseUrl, env.publishableKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const quota = await asUser.rpc("use_ai_photo_quota");
  if (quota.error) return json(quota.error.code === "54000" ? 429 : 401, { code: quota.error.code === "54000" ? "quota" : "token_rejected" });
  const out = await runCoach(env.anthropic, parsed.data, (url, init) => fetch(url, init));
  if (!out.ok) { console.error("[familyos] coach call failed", { reason: out.reason, status: out.status }); return json(502, { code: out.reason }); }
  return json(200, out.result);
}
