/** POST /api/beste/sync — a parent refreshes all their beste.schule connections now. */
import { adminClient, authFailure, isParent, json, parentFromRequest } from "../../../../lib/server/admin.ts";
import { syncBeste, type BesteConn } from "../../../../lib/server/beste.ts";
import { serverEnv } from "../../../../lib/server/env.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  const env = serverEnv();
  if (!env) return json(503, { error: "Der Server ist noch nicht eingerichtet." });
  const admin = adminClient(env);
  const parent = await parentFromRequest(req, admin);
  if (!isParent(parent)) return authFailure(parent.failure);
  const { data, error } = await admin.rpc("srv_beste_connections", { p_person: parent.person });
  if (error) return json(500, { error: "Das hat nicht geklappt." });
  const results = [];
  for (const c of (data ?? []) as BesteConn[]) results.push({ child: c.child_name, ...(await syncBeste(admin, env.beste, c)) });
  return json(200, { results });
}
