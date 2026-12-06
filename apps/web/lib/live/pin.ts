"use client";
/**
 * 4-digit PIN lock on a child's device (ADR-0007 point 3). The PIN is a convenience lock against siblings
 * picking up the wrong tablet; it is NOT an access credential (access is the device session + RLS).
 * Stored only on this device as a salted PBKDF2 hash; unlocked state lasts until the app/tab is closed
 * or 15 minutes of inactivity.
 */
const KEY = "familyos.pin.v1";
const UNLOCK = "familyos.pin.unlocked";
const IDLE_MS = 15 * 60_000;
export const validPin = (pin: string) => /^\d{4}$/.test(pin);

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf)));
async function derive(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 150_000 }, key, 256));
}
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage off */ } } };

export const hasPin = () => !!store.get(KEY);

/**
 * "Eigenes Gerät": the child's own iPhone is already protected by Face ID, so the app opens without a PIN
 * (Sprint 2, A1). Shared devices keep the PIN. Stored per device; switching to the parents' area always needs Google.
 */
const OWN = "familyos.pin.own-device";
export const isOwnDevice = () => store.get(OWN) === "1";
export function setOwnDevice(own: boolean) {
  try { if (own) { localStorage.setItem(OWN, "1"); localStorage.removeItem(KEY); } else localStorage.removeItem(OWN); } catch { /* storage off */ }
}
export async function setPin(pin: string) {
  if (!validPin(pin)) throw new Error("PIN must be 4 digits");
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  store.set(KEY, JSON.stringify({ salt: b64(salt), hash: await derive(pin, salt) }));
  markUnlocked();
}
export async function checkPin(pin: string) {
  const raw = store.get(KEY);
  if (!raw || !validPin(pin)) return false;
  const { salt, hash } = JSON.parse(raw) as { salt: string; hash: string };
  const ok = (await derive(pin, new Uint8Array(Uint8Array.from(atob(salt), c => c.charCodeAt(0))))) === hash;
  if (ok) markUnlocked();
  return ok;
}
export function markUnlocked() { try { sessionStorage.setItem(UNLOCK, String(Date.now())); } catch { /* ignore */ } }
export function isUnlocked() {
  try { const t = Number(sessionStorage.getItem(UNLOCK)); return t > 0 && Date.now() - t < IDLE_MS; } catch { return false; }
}
export function lockNow() { try { sessionStorage.removeItem(UNLOCK); } catch { /* ignore */ } }

/** Removes this device's PIN (used when a parent takes over a device that was connected as a child's). */
export function forgetPin() { try { localStorage.removeItem(KEY); sessionStorage.removeItem(UNLOCK); } catch { /* ignore */ } }
