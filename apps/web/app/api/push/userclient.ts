import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { ServerEnv } from "../../../lib/server/env.ts";

/** Supabase client acting as the signed-in user (their token), so RLS and the RPC checks decide. */
export function userClient(env: ServerEnv, req: Request) {
  const token = /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token || !env.publishableKey) return null;
  return createClient(env.supabaseUrl, env.publishableKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
}
