import "server-only";
import { normaliseVapid, vapidProblems } from "../push/vapid.ts";
/** Server-only configuration. Missing values disable the feature with a clear message instead of failing silently. */
export interface GoogleEnv { clientId: string; clientSecret: string; redirectUri?: string }
export interface AnthropicEnv { apiKey: string; model: string }
export interface PushEnv { publicKey: string; privateKey: string; subject: string }
export interface BesteEnv { clientId: string }
export interface ServerEnv { beste: BesteEnv; supabaseUrl: string; supabaseSecret: string; publishableKey: string | null; google: GoogleEnv | null; anthropic: AnthropicEnv | null; push: PushEnv | null; cronSecret: string | null }

export function serverEnv(env: Record<string, string | undefined> = process.env): ServerEnv | null {
  const tidy = (v?: string) => v?.trim().replace(/^["']|["']$/g, "").trim() || undefined;
  const supabaseUrl = tidy(env.NEXT_PUBLIC_SUPABASE_URL)?.replace(/\/+$/, "");
  const supabaseSecret = tidy(env.SUPABASE_SECRET_KEY);
  if (!supabaseUrl || !supabaseSecret) return null;
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(supabaseUrl) && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(supabaseUrl)) return null;
  const clientId = tidy(env.GOOGLE_CLIENT_ID), clientSecret = tidy(env.GOOGLE_CLIENT_SECRET);
  const apiKey = tidy(env.ANTHROPIC_API_KEY);
  // beste.schule OAuth client "familyOS" (PKCE, public client: the id is not a secret).
  const beste = { clientId: tidy(env.BESTE_CLIENT_ID) ?? "264" };
  return { beste, supabaseUrl, supabaseSecret, publishableKey: tidy(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ?? null, google: clientId && clientSecret ? { clientId, clientSecret, redirectUri: tidy(env.GOOGLE_REDIRECT_URI) } : null,
    anthropic: apiKey ? { apiKey, model: tidy(env.ANTHROPIC_MODEL) ?? "claude-sonnet-5-5" } : null,
    push: pushEnv(env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, tidy(env.VAPID_SUBJECT)),
    cronSecret: tidy(env.CRON_SECRET) ?? null };
}

function pushEnv(publicRaw?: string, privateRaw?: string, subject?: string): PushEnv | null {
  const keys = normaliseVapid(publicRaw, privateRaw);
  if (!keys) return null;
  return { ...keys, subject: subject && /^(mailto:|https:\/\/)/.test(subject) ? subject : "https://familienplaner-rho-nine.vercel.app" };
}

/** "preview" | "production" | "development" on Vercel, "lokal" elsewhere. */
export const deployEnvironment = () => process.env.VERCEL_ENV ?? "lokal";

/** Names-only check of the reminder settings for the "not configured" message. Never returns values. */
export function pushConfigProblems(env: Record<string, string | undefined> = process.env): string[] {
  return [...(env.SUPABASE_SECRET_KEY?.trim() ? [] : ["SUPABASE_SECRET_KEY fehlt"]), ...vapidProblems(env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, env.CRON_SECRET)];
}
