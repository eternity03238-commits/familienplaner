import "server-only";
/** Server-only configuration. Missing values disable the feature with a clear message instead of failing silently. */
export interface GoogleEnv { clientId: string; clientSecret: string; redirectUri?: string }
export interface AnthropicEnv { apiKey: string; model: string }
export interface ServerEnv { supabaseUrl: string; supabaseSecret: string; publishableKey: string | null; google: GoogleEnv | null; anthropic: AnthropicEnv | null }

export function serverEnv(env: Record<string, string | undefined> = process.env): ServerEnv | null {
  const tidy = (v?: string) => v?.trim().replace(/^["']|["']$/g, "").trim() || undefined;
  const supabaseUrl = tidy(env.NEXT_PUBLIC_SUPABASE_URL)?.replace(/\/+$/, "");
  const supabaseSecret = tidy(env.SUPABASE_SECRET_KEY);
  if (!supabaseUrl || !supabaseSecret) return null;
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(supabaseUrl) && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(supabaseUrl)) return null;
  const clientId = tidy(env.GOOGLE_CLIENT_ID), clientSecret = tidy(env.GOOGLE_CLIENT_SECRET);
  const apiKey = tidy(env.ANTHROPIC_API_KEY);
  return { supabaseUrl, supabaseSecret, publishableKey: tidy(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ?? null, google: clientId && clientSecret ? { clientId, clientSecret, redirectUri: tidy(env.GOOGLE_REDIRECT_URI) } : null,
    anthropic: apiKey ? { apiKey, model: tidy(env.ANTHROPIC_MODEL) ?? "claude-sonnet-5-5" } : null };
}
