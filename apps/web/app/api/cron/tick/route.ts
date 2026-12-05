/**
 * POST /api/cron/tick — called every minute by Supabase pg_cron (migration 0019) with the Vault token in
 * `x-familyos-tick`. Sends due timer alarms, imports beste.schule where due (asked for, or older than 2 hours
 * during the day), and sends the evening overview once a day at 17:30 Berlin. Idempotent; no data in the reply.
 */
import { adminClient, json } from "../../../../lib/server/admin.ts";
import { serverEnv } from "../../../../lib/server/env.ts";
import { sendTo } from "../../../../lib/server/push.ts";
import { syncBeste, type BesteConn } from "../../../../lib/server/beste.ts";
import { digestText } from "../../../../lib/push/digest.ts";
import { timerAlarmText } from "../../../../lib/push/timer.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request): Promise<Response> {
  const env = serverEnv();
  if (!env) return json(503, { code: "not_configured" });
  const token = req.headers.get("x-familyos-tick") ?? "";
  if (!/^[a-f0-9]{64}$/.test(token)) return json(401, { code: "unauthorized" });
  const admin = adminClient(env);
  const ok = await admin.rpc("srv_tick_ok", { p_token: token });
  if (ok.error || ok.data !== true) return json(401, { code: "unauthorized" });
  const out = { alarms: 0, school: 0, digest: false };

  // 1) Timer alarms – first, they are the time-critical part.
  if (env.push) {
    const due = await admin.rpc("srv_claim_timer_alarms");
    for (const a of (due.data ?? []) as { person_id: string; title: string }[]) {
      out.alarms += (await sendTo(admin, env.push, a.person_id, { ...timerAlarmText(a.title), url: "/explore", tag: `timer-${a.person_id}` })).sent;
    }
  }
  // 2) beste.schule where due (at most 3 per minute keeps the call short).
  const conns = await admin.rpc("srv_beste_due", { p_limit: 3 });
  for (const c of (conns.data ?? []) as BesteConn[]) if ((await syncBeste(admin, env.beste, c)).ok) out.school += 1;
  // 3) Evening overview at 17:30 Berlin, once per day (srv_claim_digest also guards against the Vercel cron).
  const now = new Date();
  const hm = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  if (env.push && hm >= "17:30" && hm < "17:40") {
    const tomorrow = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now.getTime() + 86_400_000));
    const claim = await admin.rpc("srv_claim_digest", { p_day: tomorrow });
    if (claim.data === true) {
      out.digest = true;
      const { data } = await admin.rpc("srv_daily_digest", { p_day: tomorrow });
      const byPerson = new Map<string, { kind: string; line: string; sort_at: string }[]>();
      for (const r of (data ?? []) as { person_id: string; kind: string; line: string; sort_at: string }[]) byPerson.set(r.person_id, [...(byPerson.get(r.person_id) ?? []), r]);
      for (const [person, lines] of byPerson) { const text = digestText(lines); if (text) await sendTo(admin, env.push, person, { ...text, url: "/", tag: `digest-${tomorrow}` }); }
    }
  }
  return json(200, out);
}
