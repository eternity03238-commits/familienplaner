import "server-only";
/** Server-only configuration. Missing values disable the feature with a clear message instead of failing silently. */
export interface GoogleEnv { clientId: string; clientSecret: string; redirectUri?: string }
export interface AnthropicEnv { apiKey: string; model: string }
export interface PushEnv { publicKey: string; privateKey: string; subject: string }
export interface ServerEnv { supabaseUrl: string; supabaseSecret: string; publishableKey: string | null; google: GoogleEnv | null; anthropic: AnthropicEnv | null; push: PushEnv | null; cronSecret: string | null }

export function serverEnv(env: Record<string, string | undefined> = process.env): ServerEnv | null {
  const tidy = (v?: string) => v?.trim().replace(/^["']|["']$/g, "").trim() || undefined;
  const supabaseUrl = tidy(env.NEXT_PUBLIC_SUPABASE_URL)?.replace(/\/+$/, "");
  const supabaseSecret = tidy(env.SUPABASE_SECRET_KEY);
  if (!supabaseUrl || !supabaseSecret) return null;
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(supabaseUrl) && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(supabaseUrl)) return null;
  const clientId = tidy(env.GOOGLE_CLIENT_ID), clientSecret = tidy(env.GOOGLE_CLIENT_SECRET);
  const apiKey = tidy(env.ANTHROPIC_API_KEY);
  return { supabaseUrl, supabaseSecret, publishableKey: tidy(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ?? null, google: clientId && clientSecret ? { clientId, clientSecret, redirectUri: tidy(env.GOOGLE_REDIRECT_URI) } : null,
    anthropic: apiKey ? { apiKey, model: tidy(env.ANTHROPIC_MODEL) ?? "claude-sonnet-5-5" } : null,
    push: pushEnv(tidy(env.VAPID_PUBLIC_KEY), tidy(env.VAPID_PRIVATE_KEY), tidy(env.VAPID_SUBJECT)),
    cronSecret: tidy(env.CRON_SECRET) ?? null };
}

/** VAPID keys as produced by /einrichten/schluessel (base64url; public 65 bytes, private 32 bytes). */
function pushEnv(publicKey?: string, privateKey?: string, subject?: string): PushEnv | null {
  if (!publicKey || !privateKey || !/^[A-Za-z0-9_-]{86,88}$/.test(publicKey) || !/^[A-Za-z0-9_-]{42,44}$/.test(privateKey)) return null;
  return { publicKey, privateKey, subject: subject && /^(mailto:|https:\/\/)/.test(subject) ? subject : "https://familienplaner-rho-nine.vercel.app" };
}
