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
  const r = await sendTo(adminClient(env), env.push, String(me.data), { title: "familyOS", body: "So sehen eure Erinnerungen aus. 👍", url: "/", tag: "test" });
  if (r.sent) return json(200, { sent: r.sent });
  if (r.lookupFailed) return json(500, { code: "lookup_failed", error: "Die Geräteliste konnte nicht gelesen werden (Code lookup_failed). Bitte den Supabase-Server-Schlüssel in Vercel prüfen." });
  if (r.devices === 0) return json(404, { code: "no_device", error: "Für dein Konto ist noch kein Gerät gespeichert (Code no_device). Bitte „Ausschalten“ und wieder „Einschalten“." });
  const code = r.statuses[0] ?? 0;
  const hint = code === 403 || code === 401
    ? "Meist passen VAPID_PUBLIC_KEY und VAPID_PRIVATE_KEY nicht zusammen. Bitte unter /einrichten/schluessel einmal neu erzeugen, beide Werte in Vercel ersetzen und Bescheid geben."
    : code === 0 ? "Der Mitteilungsdienst war nicht erreichbar. Bitte gleich noch einmal versuchen." : "Bitte gleich noch einmal versuchen.";
  return json(502, { code: `push_${code}`, error: `Der Mitteilungsdienst hat abgelehnt (Code ${code}). ${hint}` });
}
