import "server-only";
/**
 * Pairing a child's device (ADR-0007 point 3). The server creates a dedicated auth account for the device,
 * binds it to the child through srv_redeem_child_pairing, and hands the device a session. The random password
 * exists only inside this function and is never stored or returned; the child never sees an email or password.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

export const RedeemBody = z.object({
  code: z.string().regex(/^(?:[A-Za-z0-9_-]{20,80}|[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4})$/),
  label: z.string().trim().max(40).optional()
});
export type RedeemResult =
  | { ok: true; childName: string; accessToken: string; refreshToken: string }
  | { ok: false; status: number; error: string };

const INVALID = "Der Code ist abgelaufen oder wurde schon benutzt. Bitte am Elternhandy einen neuen Code anzeigen.";

export async function redeemPairing(admin: SupabaseClient, supabaseUrl: string, publishableKey: string, body: unknown): Promise<RedeemResult> {
  const parsed = RedeemBody.safeParse(body);
  if (!parsed.success) return { ok: false, status: 400, error: INVALID };
  const { code } = parsed.data;
  const label = parsed.data.label || "Gerät";

  const { data: name, error: checkError } = await admin.rpc("srv_check_pairing_code", { p_code: code });
  if (checkError) return { ok: false, status: 500, error: "Das hat nicht geklappt. Bitte noch einmal versuchen." };
  if (typeof name !== "string") return { ok: false, status: 400, error: INVALID };

  const email = `geraet-${randomUUID()}@geraete.familyos.invalid`;
  const password = randomBytes(32).toString("base64url");
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { familyos_kind: "child_device" } });
  if (created.error || !created.data.user) return { ok: false, status: 500, error: "Das Gerät konnte nicht angelegt werden. Bitte noch einmal versuchen." };
  const deviceUser = created.data.user.id;

  const redeemed = await admin.rpc("srv_redeem_child_pairing", { p_code: code, p_device_auth_user: deviceUser, p_label: label });
  const row = Array.isArray(redeemed.data) ? redeemed.data[0] as { child_name: string } | undefined : undefined;
  if (redeemed.error || !row) {
    await admin.auth.admin.deleteUser(deviceUser);
    return { ok: false, status: 400, error: INVALID };
  }

  const anon = createClient(supabaseUrl, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const signedIn = await anon.auth.signInWithPassword({ email, password });
  if (signedIn.error || !signedIn.data.session) return { ok: false, status: 500, error: "Verbunden, aber die Anmeldung auf dem Gerät hat nicht geklappt. Bitte einen neuen Code anzeigen." };
  return { ok: true, childName: row.child_name, accessToken: signedIn.data.session.access_token, refreshToken: signedIn.data.session.refresh_token };
}
