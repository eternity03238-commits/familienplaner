import "server-only";
/**
 * Supabase client with the secret key (service_role). Server routes only; never imported by client code
 * (`server-only` makes a client import a build error). Only srv_* functions are called with it.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ServerEnv } from "./env.ts";

export function adminClient(env: ServerEnv): SupabaseClient {
  return createClient(env.supabaseUrl, env.supabaseSecret, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type AuthFailure = "no_token" | "token_rejected" | "server_key_rejected" | "no_family";
const FAILURE_TEXT: Record<AuthFailure, string> = {
  no_token: "Bitte neu anmelden.",
  token_rejected: "Deine Anmeldung ist abgelaufen. Bitte ab- und wieder anmelden.",
  server_key_rejected: "Der Server-Schlüssel SUPABASE_SECRET_KEY in Vercel passt nicht zum Supabase-Projekt (Code server_key_rejected).",
  no_family: "Dieses Konto gehört noch zu keiner Familie. Bitte zuerst unter „Einrichten“ die Familie anlegen (Code no_family)."
};

/** Resolves the signed-in parent from the `Authorization: Bearer <access token>` header (no cookies → no CSRF).
 *  On failure it says which step failed (never any secret), so setup problems can be fixed without guessing. */
export async function parentFromRequest(req: Request, admin: SupabaseClient): Promise<{ person: string; email: string } | { failure: AuthFailure }> {
  const token = /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return { failure: "no_token" };
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) {
    const keyProblem = error?.status === 401 && /api key|apikey|invalid.*key/i.test(error.message ?? "");
    console.error("[familyos] auth.getUser failed", { status: error?.status, code: (error as { code?: string } | null)?.code });
    return { failure: keyProblem ? "server_key_rejected" : "token_rejected" };
  }
  const { data: person, error: e2 } = await admin.rpc("srv_parent_person", { p_auth_user: data.user.id });
  if (e2) {
    console.error("[familyos] srv_parent_person failed", { code: e2.code, hint: e2.hint });
    return { failure: "server_key_rejected" };
  }
  if (typeof person !== "string") return { failure: "no_family" };
  return { person, email: data.user.email ?? "" };
}
export const authFailure = (f: AuthFailure) => json(401, { error: FAILURE_TEXT[f], code: f });
export const isParent = (r: Awaited<ReturnType<typeof parentFromRequest>>): r is { person: string; email: string } => "person" in r;

export function json(status: number, body: unknown) { return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } }); }
