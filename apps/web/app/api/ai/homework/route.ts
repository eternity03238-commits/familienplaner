/**
 * POST /api/ai/homework — photo of a homework diary → task proposals (ADR-0009).
 * Signed-in parent or child device (Bearer token). The database counts the call and caps it (use_ai_photo_quota),
 * using the user's own token, so RLS decides who that is. Nothing is stored; the app saves only what the user confirms.
 */
import { createClient } from "@supabase/supabase-js";
import { HomeworkRequest, normalise } from "@familyos/ai/homework";
import { json } from "../../../../lib/server/admin.ts";
import { serverEnv } from "../../../../lib/server/env.ts";
import { ModelError, readHomework } from "../../../../lib/server/homework.ts";

export const runtime = "nodejs";
export const maxDuration = 30;

const TZ = "Europe/Berlin";
export async function POST(req: Request): Promise<Response> {
  const env = serverEnv();
  if (!env?.anthropic || !env.publishableKey) return json(503, { code: "not_configured", error: "Die Foto-Erkennung ist noch nicht eingeschaltet." });
  const token = /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return json(401, { code: "no_token", error: "Bitte neu anmelden." });
  if (Number(req.headers.get("content-length") ?? 0) > 4_800_000) return json(413, { code: "too_big", error: "Das Foto ist zu groß." });

  let body: unknown;
  try { body = await req.json(); } catch { return json(400, { code: "bad_request", error: "Das Foto kam nicht richtig an. Bitte noch einmal." }); }
  const parsed = HomeworkRequest.safeParse(body);
  if (!parsed.success) return json(400, { code: "bad_request", error: "Bitte ein Foto (JPEG, PNG oder WebP) wählen." });

  const asUser = createClient(env.supabaseUrl, env.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } }
  });
  const quota = await asUser.rpc("use_ai_photo_quota");
  if (quota.error) {
    if (quota.error.code === "54000") return json(429, { code: "quota", error: "Für heute sind genug Fotos ausgewertet. Morgen geht es weiter." });
    console.error("[familyos] ai quota check failed", { code: quota.error.code });
    return json(401, { code: "token_rejected", error: "Bitte neu anmelden." });
  }

  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const weekday = new Intl.DateTimeFormat("de-DE", { timeZone: TZ, weekday: "long" }).format(now);
  try {
    const raw = await readHomework(env.anthropic, parsed.data.image, today, weekday);
    return json(200, normalise(raw, today));
  } catch (e) {
    const code = e instanceof ModelError ? e.code : "upstream";
    const status = e instanceof ModelError ? e.status : 0, detail = e instanceof ModelError ? e.detail : "";
    // A setup problem (key 401/403, unknown model 404, no credit 400/402) is not "try later": say so, with the status.
    const setup = status === 401 || status === 403 || status === 404 || status === 400 || status === 402;
    return json(502, { code, status, detail, error: code === "timeout" ? "Das hat zu lange gedauert. Bitte noch einmal versuchen."
      : setup ? `Die Foto-Erkennung ist falsch eingerichtet (Fehler ${status}). Bitte den Eltern Bescheid sagen.`
      : "Die Foto-Erkennung ist gerade nicht erreichbar. Bitte später noch einmal." });
  }
}
