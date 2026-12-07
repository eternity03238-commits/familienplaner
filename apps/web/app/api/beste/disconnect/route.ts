/** POST /api/beste/disconnect {connection} — a parent removes the link; tokens are deleted. */
import { z } from "zod";
import { adminClient, authFailure, isParent, json, parentFromRequest } from "../../../../lib/server/admin.ts";
import { serverEnv } from "../../../../lib/server/env.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const Body = z.object({ connection: z.uuid() });

export async function POST(req: Request) {
  const env = serverEnv();
  if (!env) return json(503, { error: "Der Server ist noch nicht eingerichtet." });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return json(400, { error: "Unbekannte Verbindung." });
  const admin = adminClient(env);
  const parent = await parentFromRequest(req, admin);
  if (!isParent(parent)) return authFailure(parent.failure);
  const { error } = await admin.rpc("srv_disconnect_beste", { p_person: parent.person, p_connection: body.data.connection });
  if (error) return json(403, { error: "Diese Verbindung gehört nicht zu dir." });
  return json(200, { ok: true });
}
