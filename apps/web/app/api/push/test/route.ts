/** POST /api/push/test — sends a test reminder to the caller's own devices (10 per day). */
import { adminClient, json } from "../../../../lib/server/admin.ts";
import { serverEnv } from "../../../../lib/server/env.ts";
import { sendTo } from "../../../../lib/server/push.ts";
import { userClient } from "../userclient.ts";
export const runtime = "nodejs";
export async function POST(req: Request): Promise<Response> {
  const env = serverEnv();
  if (!env?.push) return json(503, { code: "not_configured", error: "Mitteilungen sind noch nicht eingerichtet." });
  const user = userClient(env, req);
  if (!user) return json(401, { code: "no_token", error: "Bitte neu anmelden." });
  const me = await user.rpc("push_self_test");
  if (me.error) return me.error.code === "54000" ? json(429, { code: "quota", error: "Für heute genug Tests." }) : json(401, { code: "token_rejected", error: "Bitte neu anmelden." });
  const r = await sendTo(adminClient(env), env.push, String(me.data), { title: "FamilyOS", body: "So sehen eure Erinnerungen aus. 👍", url: "/", tag: "test" });
  return r.sent ? json(200, r) : json(404, { code: "no_device", error: "Auf diesem Gerät sind Mitteilungen noch nicht eingeschaltet." });
}
