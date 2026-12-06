/**
 * GET /api/push/daily — evening overview for tomorrow. Called by Vercel Cron (production) with
 * `Authorization: Bearer $CRON_SECRET`. Runs at most once per day (srv_claim_digest).
 */
import { adminClient, json } from "../../../../lib/server/admin.ts";
import { serverEnv } from "../../../../lib/server/env.ts";
import { sendTo } from "../../../../lib/server/push.ts";
import { digestText } from "../../../../lib/push/digest.ts";
import { syncBeste, type BesteConn } from "../../../../lib/server/beste.ts";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET(req: Request): Promise<Response> {
  const env = serverEnv();
  if (!env?.push || !env.cronSecret) return json(503, { code: "not_configured" });
  if (req.headers.get("authorization") !== `Bearer ${env.cronSecret}`) return json(401, { code: "unauthorized" });
  const admin = adminClient(env);
  // School data first, so tomorrow's homework from beste.schule is part of the evening overview.
  const conns = await admin.rpc("srv_beste_connections", { p_person: null });
  for (const c of (conns.data ?? []) as BesteConn[]) await syncBeste(admin, env.beste, c);
  const tomorrow = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + 86_400_000));
  const claim = await admin.rpc("srv_claim_digest", { p_day: tomorrow });
  if (claim.error) return json(500, { code: "claim_failed" });
  if (claim.data !== true) return json(200, { skipped: "already_sent" });
  const { data, error } = await admin.rpc("srv_daily_digest", { p_day: tomorrow });
  if (error) return json(500, { code: "digest_failed" });
  const byPerson = new Map<string, { kind: string; line: string; sort_at: string }[]>();
  for (const r of (data ?? []) as { person_id: string; kind: string; line: string; sort_at: string }[]) {
    byPerson.set(r.person_id, [...(byPerson.get(r.person_id) ?? []), r]);
  }
  let sent = 0;
  for (const [person, lines] of byPerson) {
    const text = digestText(lines);
    if (text) sent += (await sendTo(admin, env.push, person, { ...text, url: "/", tag: `digest-${tomorrow}` })).sent;
  }
  return json(200, { people: byPerson.size, sent });
}
