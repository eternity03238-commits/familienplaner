/** Pure checks for the reminder (VAPID) settings, ADR-0010. No IO, never returns key values. */

/** Accepts base64url or plain base64 (with +/ and = padding), with stray spaces, line breaks and quotes removed. */
export const b64url = (v?: string) =>
  v?.trim().replace(/^["']|["']$/g, "").replace(/\s+/g, "").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") || undefined;
const PUB = /^[A-Za-z0-9_-]{86,88}$/, PRIV = /^[A-Za-z0-9_-]{42,44}$/;

export function normaliseVapid(publicRaw?: string, privateRaw?: string): { publicKey: string; privateKey: string } | null {
  const publicKey = b64url(publicRaw), privateKey = b64url(privateRaw);
  return publicKey && privateKey && PUB.test(publicKey) && PRIV.test(privateKey) ? { publicKey, privateKey } : null;
}

/** Names and lengths only, e.g. "VAPID_PUBLIC_KEY fehlt" or "… sind vertauscht". */
export function vapidProblems(publicRaw?: string, privateRaw?: string, cron?: string): string[] {
  const pub = b64url(publicRaw), priv = b64url(privateRaw);
  if (pub && priv && PRIV.test(pub) && PUB.test(priv)) return ["VAPID_PUBLIC_KEY und VAPID_PRIVATE_KEY sind vertauscht"];
  const out: string[] = [];
  if (!pub) out.push("VAPID_PUBLIC_KEY fehlt");
  else if (!PUB.test(pub)) out.push(`VAPID_PUBLIC_KEY hat ein unerwartetes Format (${pub.length} statt 87 Zeichen)`);
  if (!priv) out.push("VAPID_PRIVATE_KEY fehlt");
  else if (!PRIV.test(priv)) out.push(`VAPID_PRIVATE_KEY hat ein unerwartetes Format (${priv.length} statt 43 Zeichen)`);
  if (!cron?.trim()) out.push("CRON_SECRET fehlt (nur für die Abendübersicht nötig)");
  return out;
}
