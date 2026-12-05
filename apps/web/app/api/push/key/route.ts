/** GET /api/push/key — public VAPID key for subscribing (public by design). */
import { json } from "../../../../lib/server/admin.ts";
import { deployEnvironment, pushConfigProblems, serverEnv } from "../../../../lib/server/env.ts";
export const dynamic = "force-dynamic";
export function GET(): Response {
  const env = serverEnv();
  if (env?.push) return json(200, { publicKey: env.push.publicKey });
  // Names and lengths only, never values: lets the owner see which Vercel entry is missing or mistyped.
  return json(503, { code: "not_configured", error: "Mitteilungen sind noch nicht eingerichtet.", problems: pushConfigProblems(), environment: deployEnvironment() });
}
