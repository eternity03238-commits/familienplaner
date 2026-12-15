"use client";
/**
 * Creates the two keys for reminders (VAPID, ECDH P-256) right here in the browser. Nothing is sent anywhere:
 * the owner copies them into Vercel, so the secret never passes through a chat, an e-mail or Git (ADR-0010).
 */
import { Check, Copy, KeyRound } from "lucide-react";
import { useState } from "react";

const b64url = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function newKeys() {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const publicKey = b64url(await crypto.subtle.exportKey("raw", pair.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const cron = b64url(crypto.getRandomValues(new Uint8Array(32)));
  return { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: jwk.d!, CRON_SECRET: cron };
}

export function KeyGenerator() {
  const [keys, setKeys] = useState<Record<string, string> | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (name: string, value: string) => { try { await navigator.clipboard.writeText(value); setCopied(name); } catch { /* select manually */ } };
  return (
    <main className="fo-live" style={{ maxWidth: 640, margin: "0 auto", padding: 24 }}>
      <h1>Schlüssel für Erinnerungen</h1>
      <p>Diese Seite erzeugt drei Werte direkt in deinem Browser. Sie werden nirgendwohin geschickt und nicht gespeichert. Trag sie in Vercel ein und schließ die Seite danach.</p>
      <button type="button" className="fo-button fo-button--primary" onClick={() => void newKeys().then(k => { setKeys(k); setCopied(null); })}>
        <KeyRound size={16} aria-hidden="true" />{keys ? "Neue Werte erzeugen" : "Werte erzeugen"}
      </button>
      {keys && <>
        <ol className="fo-live-how">
          <li>In Vercel: Projekt <strong>familienplaner</strong> → <strong>Settings → Environment Variables</strong>.</li>
          <li>Jeden Wert unten als eigene Variable anlegen: Name links, Wert über „Kopieren“. Umgebungen <strong>Production</strong> und <strong>Preview</strong>, „Sensitive“ anhaken.</li>
          <li>Danach unter <strong>Deployments</strong> die neueste Version mit <strong>Redeploy</strong> neu bauen.</li>
        </ol>
        <dl className="fo-keys">
          {Object.entries(keys).map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                <input readOnly value={value} aria-label={name} onFocus={e => e.currentTarget.select()} />
                <button type="button" className="fo-button fo-button--secondary" onClick={() => void copy(name, value)}>
                  {copied === name ? <><Check size={16} aria-hidden="true" />Kopiert</> : <><Copy size={16} aria-hidden="true" />Kopieren</>}
                </button>
              </dd>
            </div>
          ))}
        </dl>
        <p className="fo-live-small">Wichtig: Alle drei Werte gehören zusammen. Wenn du neue erzeugst, müssen alle drei in Vercel ersetzt werden und jedes Gerät die Erinnerungen einmal neu einschalten.</p>
      </>}
    </main>
  );
}
