"use client";
/**
 * Patchwork (Sprint 2, C): per child, who outside the family may see what. Invite by link (single use, 7 days),
 * choose areas, "only see" or "also tick off", optional end date; revoke any time.
 */
import { useCallback, useEffect, useId, useState } from "react";
import { Share2, UserPlus, X } from "lucide-react";
import { AREA_LABEL, createShare, listShares, revokeShare, shareLink, type Share, type ShareArea } from "../../lib/live/share-client.ts";
import type { LiveFamily } from "../../lib/live/session.ts";
import { ActionButton } from "../ui.tsx";

const AREAS: ShareArea[] = ["tasks", "exams", "schedule"];

export function ChildShares({ family }: { family: LiveFamily }) {
  const children = family.members.filter(m => m.role === "child");
  return <>{children.map(c => <OneChild key={c.personId} id={c.personId} name={c.name} />)}</>;
}

function OneChild({ id, name }: { id: string; name: string }) {
  const uid = useId();
  const [shares, setShares] = useState<Share[] | null>(null);
  const [open, setOpen] = useState(false);
  const [areas, setAreas] = useState<ShareArea[]>(["tasks", "exams"]);
  const [write, setWrite] = useState(false), [until, setUntil] = useState("");
  const [link, setLink] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const load = useCallback(() => { void listShares(id).then(setShares); }, [id]);
  useEffect(load, [load]);
  const create = async () => {
    if (!areas.length) { setErr("Bitte mindestens einen Bereich wählen."); return; }
    setBusy(true); setErr(null);
    const r = await createShare(id, areas, write, until || null);
    setBusy(false);
    if (!r.ok) { setErr(r.message); return; }
    setLink(shareLink(window.location.origin, r.data));
  };
  const share = async () => {
    if (!link) return;
    const text = `Du kannst ${name} in familyOS begleiten. Der Link gilt 7 Tage und nur einmal:`;
    try { if (navigator.share) await navigator.share({ title: "familyOS", text, url: link }); else await navigator.clipboard.writeText(link); } catch { /* cancelled */ }
  };
  return (
    <div className="fo-kid-plan">
      <p className="fo-kid-plan__head"><UserPlus size={18} aria-hidden="true" /><strong>{name}: weitere Bezugspersonen</strong></p>
      {shares?.length ? (
        <ul className="fo-live-members">
          {shares.map(s => (
            <li key={s.personId}>
              <span aria-hidden="true">{s.name[0]}</span>
              <strong>{s.name}</strong>
              <small>{s.canWrite ? "sieht und hakt ab" : "sieht"}{s.until ? ` · bis ${new Date(s.until).toLocaleDateString("de-DE")}` : ""}</small>
              <button type="button" className="fo-live-icon" aria-label={`Freigabe für ${s.name} beenden`}
                onClick={() => { if (confirm(`${s.name} sieht danach nichts mehr von ${name}. Beenden?`)) void revokeShare(id, s.personId).then(load); }}><X size={16} aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      ) : <p className="fo-live-small">Zum Beispiel der andere Elternteil im Wechselmodell, Stiefeltern oder Oma. Sie sehen nur {name}s Sachen, nichts von eurer Familie.</p>}
      {!open ? <ActionButton tone="secondary" onClick={() => { setOpen(true); setLink(null); }}>Bezugsperson einladen</ActionButton> : link ? (
        <>
          <p className="fo-live-small">Link erstellt. Er gilt 7 Tage und nur einmal.</p>
          <ActionButton onClick={() => void share()}><Share2 size={16} aria-hidden="true" />Link teilen</ActionButton>
          <ActionButton tone="quiet" onClick={() => { setOpen(false); load(); }}>Fertig</ActionButton>
        </>
      ) : (
        <fieldset className="fo-kid-look">
          <legend>Was darf die Person von {name} sehen?</legend>
          {AREAS.map(a => <label key={a}><input type="checkbox" checked={areas.includes(a)} onChange={e => setAreas(x => e.target.checked ? [...x, a] : x.filter(y => y !== a))} />{AREA_LABEL[a]}</label>)}
          <label><input type="checkbox" checked={write} onChange={e => setWrite(e.target.checked)} />Darf auch abhaken</label>
          <label htmlFor={`${uid}-u`}>Bis (optional)</label>
          <input id={`${uid}-u`} type="date" value={until} onChange={e => setUntil(e.target.value)} />
          {err && <p className="fo-status fo-status--warning" role="alert">{err}</p>}
          <ActionButton onClick={() => void create()} disabled={busy}>Einladungslink erstellen</ActionButton>
          <ActionButton tone="quiet" onClick={() => setOpen(false)}>Abbrechen</ActionButton>
        </fieldset>
      )}
    </div>
  );
}
