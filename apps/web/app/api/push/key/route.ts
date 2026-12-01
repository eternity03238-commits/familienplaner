/** GET /api/push/key — public VAPID key for subscribing (public by design). */
import { json } from "../../../../lib/server/admin.ts";
import { serverEnv } from "../../../../lib/server/env.ts";
export const dynamic = "force-dynamic";
export function GET(): Response {
  const env = serverEnv();
  return env?.push ? json(200, { publicKey: env.push.publicKey }) : json(503, { code: "not_configured", error: "Mitteilungen sind noch nicht eingerichtet." });
}
