/** POST /api/pairing/redeem {code, label?} — called once by a child's device after scanning the parent's ticket. */
import { serverEnv } from "../../../../lib/server/env.ts";
import { adminClient, json } from "../../../../lib/server/admin.ts";
import { redeemPairing } from "../../../../lib/server/pairing.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const env = serverEnv();
  if (!env?.publishableKey) return json(503, { error: "Der Server ist noch nicht eingerichtet." });
  const r = await redeemPairing(adminClient(env), env.supabaseUrl, env.publishableKey, await req.json().catch(() => null));
  return r.ok ? json(200, { childName: r.childName, accessToken: r.accessToken, refreshToken: r.refreshToken }) : json(r.status, { error: r.error });
}
