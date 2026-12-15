/** GET /api/beste/callback — beste.schule redirects here after the parent agreed. */
import { adminClient } from "../../../../lib/server/admin.ts";
import { besteAccount, besteExchange, syncBeste } from "../../../../lib/server/beste.ts";
import { serverEnv } from "../../../../lib/server/env.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const back = (origin: string, path: string, result: string) =>
  new Response(null, { status: 303, headers: { location: `${origin}${path}?beste=${result}`, "cache-control": "no-store", "referrer-policy": "no-referrer" } });

export async function GET(req: Request) {
  const url = new URL(req.url), origin = url.origin;
  const env = serverEnv();
  if (!env) return back(origin, "/command/verbindungen", "nicht-eingerichtet");
  const admin = adminClient(env);
  const { data } = await admin.rpc("srv_consume_oauth_state", { p_state: url.searchParams.get("state") ?? "" });
  const st = Array.isArray(data) ? data[0] as { person_id: string; provider: string; code_verifier: string; return_to: string } | undefined : undefined;
  const child = st?.provider.match(/^beste_schule:([0-9a-f-]{36})$/)?.[1];
  if (!st || !child) return back(origin, "/command/verbindungen", "abgelaufen");
  if (url.searchParams.get("error") || !url.searchParams.get("code")) return back(origin, st.return_to, "abgebrochen");
  try {
    const tokens = await besteExchange(env.beste, origin, url.searchParams.get("code")!, st.code_verifier);
    const account = await besteAccount(tokens.access_token);
    const { data: id, error } = await admin.rpc("srv_save_beste_connection", { p_person: st.person_id, p_child: child, p_account: account, p_tokens: tokens });
    if (error || typeof id !== "string") return back(origin, st.return_to, "fehler");
    const { data: rows } = await admin.rpc("srv_beste_connections", { p_person: st.person_id });
    const conn = (rows as { connection_id: string; child_name: string; tokens: never }[] | null)?.find(r => r.connection_id === id);
    const first = conn ? await syncBeste(admin, env.beste, conn) : { ok: false };
    return back(origin, st.return_to, first.ok ? "verbunden" : "verbunden-ohne-daten");
  } catch {
    return back(origin, st.return_to, "fehler");
  }
}
