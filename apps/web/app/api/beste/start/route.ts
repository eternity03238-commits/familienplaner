/** POST /api/beste/start {child} — a parent starts linking beste.schule for one of their children (ADR-0011). */
import { z } from "zod";
import { adminClient, authFailure, isParent, json, parentFromRequest } from "../../../../lib/server/admin.ts";
import { besteAuthUrl } from "../../../../lib/server/beste.ts";
import { serverEnv } from "../../../../lib/server/env.ts";
import { newSecret } from "../../../../lib/server/google.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const Body = z.object({ child: z.uuid() });

export async function POST(req: Request) {
  const env = serverEnv();
  if (!env) return json(503, { error: "Der Server ist noch nicht eingerichtet." });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return json(400, { error: "Bitte ein Kind auswählen." });
  const admin = adminClient(env);
  const parent = await parentFromRequest(req, admin);
  if (!isParent(parent)) return authFailure(parent.failure);
  const state = newSecret(), verifier = newSecret();
  // The child travels inside the one-time state record (provider "beste_schule:<child>"); the save checks guardianship.
  const { error } = await admin.rpc("srv_create_oauth_state", { p_person: parent.person, p_provider: `beste_schule:${body.data.child}`, p_state: state, p_verifier: verifier, p_return_to: "/command/verbindungen" });
  if (error) return json(500, { error: "Das hat nicht geklappt. Bitte noch einmal versuchen." });
  return json(200, { url: besteAuthUrl(env.beste, new URL(req.url).origin, state, verifier) });
}
