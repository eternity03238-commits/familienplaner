"use client";
/**
 * Parents connect a child's device with a one-time "ticket": a QR code valid for 10 minutes.
 * The child scans it with the device camera; this screen notices the new device by itself and celebrates.
 */
import qrcode from "qrcode-generator";
import { Check, Copy, RefreshCw, Smartphone, Ticket, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabase } from "../../lib/supabase/browser.ts";
import { createPairingCode, pairingLink } from "../../lib/live/pairing-client.ts";
import { explain } from "../../lib/setup/backend.ts";
import type { LiveFamily } from "../../lib/live/session.ts";
import { ActionButton, SectionHeading } from "../ui.tsx";

interface Device { id: string; childId: string; label: string; createdAt: string }
const TTL = 10 * 60;

async function fetchDevices(): Promise<Device[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const { data } = await sb.from("child_devices").select("id, child_person_id, label, created_at").is("revoked_at", null).order("created_at");
  return (data ?? []).map(d => ({ id: d.id, childId: d.child_person_id, label: d.label, createdAt: d.created_at }));
}
const expiresAt = () => Date.now() + TTL * 1000;

function useDevices() {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const load = useCallback(async () => { const list = await fetchDevices(); setDevices(list); return list; }, []);
  useEffect(() => {
    let alive = true;
    void fetchDevices().then(list => { if (alive) setDevices(list); });
    return () => { alive = false; };
  }, []);
  return { devices, load };
}

/** QR code as SVG path (dark modules on a white quiet zone, scannable in both themes). */
function Qr({ text, label }: { text: string; label: string }) {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  return (
    <svg className="fo-ticket__qr" viewBox={`0 0 ${n + 8} ${n + 8}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={n + 8} height={n + 8} fill="var(--fo-on-art)" />
      <path d={d} fill="var(--fo-art-ink)" />
    </svg>
  );
}

export function DeviceTickets({ family }: { family: LiveFamily }) {
  const children = family.members.filter(m => m.role === "child");
  const { devices, load } = useDevices();
  const dialog = useRef<HTMLDialogElement>(null);
  const [ticket, setTicket] = useState<{ childId: string; name: string; code: string; until: number; known: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [paired, setPaired] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = async (childId: string, name: string) => {
    setError(null); setPaired(null);
    const r = await createPairingCode(childId);
    if (!r.ok) { setError(r.message); return; }
    const known = (devices ?? []).filter(d => d.childId === childId).length;
    setTicket({ childId, name, code: r.code, until: expiresAt(), known });
    if (!dialog.current?.open) dialog.current?.showModal();
  };

  // While the ticket is open: tick the countdown and watch for the new device (every 3 s).
  useEffect(() => {
    if (!ticket || paired) return;
    const t = setInterval(() => {
      setNow(Date.now());
      void load().then(list => {
        const mine = list.filter(d => d.childId === ticket.childId);
        if (mine.length > ticket.known) setPaired(mine[mine.length - 1].label);
      });
    }, 3000);
    return () => clearInterval(t);
  }, [ticket, paired, load]);

  const revoke = async (d: Device, childName: string) => {
    if (!window.confirm(`${d.label} von ${childName} abmelden? Das Gerät verliert sofort den Zugriff.`)) return;
    const { error: e } = await getSupabase()!.rpc("revoke_child_device", { p_device: d.id });
    if (e) setError(explain(e)); else void load();
  };

  const left = ticket ? Math.min(TTL, Math.max(0, Math.floor((ticket.until - now) / 1000))) : 0;
  const link = ticket ? pairingLink(window.location.origin, process.env.NEXT_PUBLIC_ASSET_BASE ?? "", ticket.code) : "";

  return (
    <section aria-labelledby="live-devices">
      <SectionHeading id="live-devices" title="Geräte der Kinder" />
      <ul className="fo-live-devices">
        {children.map(c => {
          const own = (devices ?? []).filter(d => d.childId === c.personId);
          return (
            <li key={c.personId}>
              <div className="fo-live-devices__head">
                <strong>{c.name}</strong>
                <ActionButton tone="secondary" onClick={() => void open(c.personId, c.name)}><Ticket size={16} aria-hidden="true" />Gerät verbinden</ActionButton>
              </div>
              {own.length === 0 ? <p className="fo-live-small">Noch kein Gerät verbunden.</p> : (
                <ul>{own.map(d => (
                  <li key={d.id}><Smartphone size={16} aria-hidden="true" /><span>{d.label}<small> · seit {new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "numeric" }).format(new Date(d.createdAt))}</small></span>
                    <button type="button" className="fo-live-link" onClick={() => void revoke(d, c.name)}>Abmelden</button></li>
                ))}</ul>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p className="fo-status fo-status--warning" role="alert">{error}</p>}

      <dialog ref={dialog} className="fo-quick fo-ticket" aria-labelledby="ticket-title" onClose={() => setTicket(null)}>
        {ticket && (
          <div className="fo-ticket__body">
            <header className="fo-quick__head">
              <h2 id="ticket-title"><Ticket size={18} aria-hidden="true" /> Ticket für {ticket.name}</h2>
              <button type="button" className="fo-quick__close" onClick={() => dialog.current?.close()} aria-label="Schließen"><X size={20} aria-hidden="true" /></button>
            </header>
            {paired ? (
              <div className="fo-ticket__done" role="status">
                <span className="fo-ticket__burst" aria-hidden="true"><Check size={40} /></span>
                <h3>{ticket.name}s {paired} ist verbunden!</h3>
                <p>Auf dem Gerät wählt {ticket.name} jetzt eine 4-stellige PIN. Danach sieht {ticket.name} dort den eigenen Tag.</p>
                <ActionButton onClick={() => dialog.current?.close()}>Fertig</ActionButton>
              </div>
            ) : left > 0 ? <>
              <ol className="fo-ticket__steps">
                <li>Auf dem Gerät von {ticket.name} die <strong>Kamera</strong> öffnen.</li>
                <li>Diesen Code scannen und den Link antippen.</li>
                <li>{ticket.name} wählt eine 4-stellige PIN, fertig.</li>
              </ol>
              <Qr text={link} label={`QR-Code zum Verbinden des Geräts von ${ticket.name}`} />
              {/^[2-9A-Z]{4}-[2-9A-Z]{4}$/.test(ticket.code) && <p className="fo-ticket__code">Ohne Kamera oder in der Home-Bildschirm-App: <strong>Code verbinden</strong> tippen und eingeben<span aria-label={ticket.code.split("").join(" ")}>{ticket.code}</span></p>}
              <p className="fo-ticket__timer" aria-live="off">Gültig noch {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} Min. · nur einmal nutzbar</p>
              <p className="fo-live-small" role="status">Warte auf das Gerät …</p>
              <ActionButton tone="quiet" onClick={() => { void navigator.clipboard?.writeText(link); }}><Copy size={16} aria-hidden="true" />Link kopieren (ohne Kamera)</ActionButton>
            </> : (
              <div className="fo-ticket__done">
                <p>Das Ticket ist abgelaufen.</p>
                <ActionButton onClick={() => void open(ticket.childId, ticket.name)}><RefreshCw size={16} aria-hidden="true" />Neues Ticket</ActionButton>
              </div>
            )}
          </div>
        )}
      </dialog>
    </section>
  );
}
