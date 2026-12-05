"use client";
/** "Erinnerungen" card: explains Home-Bildschirm on iPhone, switches reminders on/off, sends a test. */
import { Bell, BellOff, Share } from "lucide-react";
import { useEffect, useState } from "react";
import { disablePush, enablePush, prepareServiceWorker, pushDiag, pushStatus, sendTest, type PushDiag, type PushStatus } from "../../lib/live/push-client.ts";
import { SectionHeading } from "../ui.tsx";

export function PushSettings({ child = false }: { child?: boolean }) {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [diag, setDiag] = useState<PushDiag | null>(null);
  useEffect(() => {
    let alive = true;
    prepareServiceWorker();
    void pushStatus().then(s => { if (alive) { setStatus(s); setDiag(pushDiag()); } });
    return () => { alive = false; };
  }, []);
  if (status === null) return null;
  const what = child ? "Abends siehst du, was morgen ansteht." : "Abends siehst du, was morgen ansteht, und sofort, wenn ein Kind dich um etwas bittet.";
  const on = async () => {
    setBusy(true); setMsg(null);
    const r = await enablePush();
    setBusy(false);
    if (r.ok) { setStatus("on"); const e = await sendTest(); setMsg(e ? { ok: false, text: e } : { ok: true, text: "Eingeschaltet. Gleich kommt eine Test-Mitteilung." }); }
    else { if (r.status) setStatus(r.status); setMsg({ ok: false, text: r.message }); }
  };
  const off = async () => { setBusy(true); await disablePush(); setBusy(false); setStatus("off"); setMsg({ ok: true, text: "Ausgeschaltet." }); };
  return (
    <section aria-labelledby="live-push" className="fo-live-push">
      <SectionHeading id="live-push" title="Erinnerungen" />
      {status === "unsupported" ? <>
        <p className="fo-live-small">Dieser Browser kann keine Mitteilungen empfangen. Auf dem iPhone geht das ab iOS 16.4, und nur wenn familyOS über das Symbol auf dem Home-Bildschirm geöffnet ist.</p>
      </> : status === "needs_install" ? <>
        <p className="fo-live-small">Damit dein iPhone Erinnerungen zeigen kann, leg familyOS einmal auf den Home-Bildschirm:</p>
        <ol className="fo-live-how">
          <li>Unten in Safari auf <Share size={14} aria-label="Teilen" /> tippen.</li>
          <li>„Zum Home-Bildschirm“ wählen und „Hinzufügen“ tippen.</li>
          <li>familyOS über das neue Symbol öffnen und hier „Einschalten“ tippen.</li>
        </ol>
      </> : <>
        <p className="fo-live-small">{what}</p>
        {status === "on" ? (
          <div className="fo-live-push__row">
            <button type="button" className="fo-button fo-button--secondary" disabled={busy} onClick={() => void sendTest().then(e => setMsg(e ? { ok: false, text: e } : { ok: true, text: "Test-Mitteilung ist unterwegs." }))}><Bell size={16} aria-hidden="true" />Test senden</button>
            <button type="button" className="fo-button fo-button--quiet" disabled={busy} onClick={() => void off()}><BellOff size={16} aria-hidden="true" />Ausschalten</button>
            <button type="button" className="fo-button fo-button--quiet" disabled={busy} onClick={() => void on()}>Neu verbinden</button>
          </div>
        ) : status === "denied" ? (
          <p className="fo-status fo-status--warning">Mitteilungen sind für familyOS blockiert. In den iPhone-Einstellungen unter Mitteilungen → familyOS erlauben.</p>
        ) : status === "not_configured" ? (
          <p className="fo-live-small">Erinnerungen werden gerade eingerichtet. Bald geht es los.</p>
        ) : (
          <button type="button" className="fo-button fo-button--primary" disabled={busy} aria-busy={busy} onClick={() => void on()}><Bell size={16} aria-hidden="true" />Einschalten</button>
        )}
      </>}
      {msg && <p className={`fo-status ${msg.ok ? "fo-status--success" : "fo-status--warning"}`} role="status">{msg.text}</p>}
      {diag && status !== "on" && <p className="fo-live-diag">Gerät: {diag.ios ? "iPhone/iPad" : "anderes"} · Home-Bildschirm: {diag.homeScreen ? "ja" : "nein"} · Service Worker: {diag.serviceWorker ? "ja" : "nein"} · Push: {diag.pushApi ? "ja" : "nein"} · Erlaubnis: {diag.permission}</p>}
    </section>
  );
}
