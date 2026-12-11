"use client";
/**
 * Mitteilungen für Eltern: geht von selbst auf, sobald ein Kind etwas Neues geschickt hat (Wunsch, Einlösen,
 * Stimmung), und lässt sich über die Glocke oben jederzeit wieder öffnen. Liest nur, was Eltern ohnehin sehen
 * (my_reward_goals, family_moods – Worte nur, wenn das Kind sie geteilt hat). „Gesehen“ merkt sich dieses Gerät.
 */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Bell, Gift, PartyPopper, X } from "lucide-react";
import type { LiveFamily } from "../../lib/live/session.ts";
import { closeGoal, useGoals } from "../../lib/live/rewards-client.ts";
import { moodFace, type MoodEntry } from "../../lib/live/mood-client.ts";
import { berlinDate } from "../../lib/live/google-client.ts";
import { getSupabase } from "../../lib/supabase/browser.ts";
import { announceChange } from "../../lib/live/entries.ts";
import { inboxItems, readSeen, SEEN_KEY, writeSeen, type InboxItem } from "../../lib/live/parent-inbox.ts";

const REFRESH_MS = 60_000;
const noop = () => () => {};

function useKidMoods(kids: string[], tick: number) {
  const key = kids.join(",");
  const [moods, setMoods] = useState<Record<string, MoodEntry[]>>({});
  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = getSupabase(); if (!sb || !key) return;
      const out: Record<string, MoodEntry[]> = {};
      for (const c of key.split(",")) { const { data } = await sb.rpc("family_moods", { p_child: c, p_days: 2 }); out[c] = (data as MoodEntry[] | null) ?? []; }
      if (alive) setMoods(out);
    })();
    return () => { alive = false; };
  }, [key, tick]);
  return moods;
}

export function ParentInbox({ family }: { family: LiveFamily }) {
  const kids = family.members.filter(m => m.role === "child");
  const names = Object.fromEntries(family.members.map(m => [m.personId, m.name]));
  const { goals, reload } = useGoals();
  const [tick, setTick] = useState(0);
  const moods = useKidMoods(kids.map(k => k.personId), tick);
  // Fresh while the app is open: every minute when visible, and right away when it comes back to the front.
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") { setTick(t => t + 1); reload(); } };
    const id = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh); window.addEventListener("focus", refresh);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", refresh); window.removeEventListener("focus", refresh); };
  }, [reload]);

  const [seen, setSeen] = useState<Set<string>>(() => (typeof localStorage === "undefined" ? new Set() : readSeen(safeGet())));
  const now = new Date();
  const items = goals ? inboxItems({ goals, moods, names, today: berlinDate(now), yesterday: berlinDate(new Date(now.getTime() - 86_400_000)) }) : [];
  const fresh = items.filter(i => !seen.has(i.key));
  const markSeen = useCallback((keys: string[]) => setSeen(cur => {
    const next = writeSeen(cur, keys);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(next)); } catch { /* this visit only */ }
    return new Set(next);
  }), []);

  // Opens by itself as long as something is new; closing marks everything as seen, so it stays closed until the
  // next message. The bell opens it any time.
  const [manual, setManual] = useState(false);
  const open = manual || fresh.length > 0;

  const close = () => { markSeen(items.map(i => i.key)); setManual(false); };
  const slot = useSyncExternalStore(noop, () => document.getElementById("fo-appbar-actions"), () => null);

  const bell = (
    <button type="button" className="fo-inbox-bell" onClick={() => setManual(true)} data-new={fresh.length > 0 || undefined}
      aria-label={fresh.length ? `Mitteilungen, ${fresh.length} neu` : "Mitteilungen"}>
      <Bell size={20} aria-hidden="true" />{fresh.length > 0 && <span aria-hidden="true">{fresh.length}</span>}
    </button>
  );
  return <>
    {slot && createPortal(bell, slot)}
    {open && <InboxSheet items={items} fresh={new Set(fresh.map(i => i.key))} onClose={close} onDone={() => { reload(); announceChange(); }} />}
  </>;
}

function safeGet() { try { return localStorage.getItem(SEEN_KEY); } catch { return null; } }

export function InboxSheet({ items, fresh, onClose, onDone }: { items: InboxItem[]; fresh: Set<string>; onClose: () => void; onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, string>>({});
  const redeem = (i: InboxItem) => { setBusy(i.key); void closeGoal(i.goalId!, true).then(r => { setBusy(null); if (r.ok) { setDone(d => ({ ...d, [i.key]: "Eingelöst – viel Spaß!" })); onDone(); } }); };
  return (
    <dialog ref={ref} className="fo-sheet fo-inbox" aria-labelledby="inbox-title" onClose={onClose} onCancel={onClose}>
      <div className="fo-sheet__head">
        <h2 id="inbox-title">{fresh.size ? "Neu von den Kindern" : "Mitteilungen"}</h2>
        <button type="button" className="fo-live-icon" aria-label="Schließen" onClick={() => ref.current?.close()}><X size={20} aria-hidden="true" /></button>
      </div>
      {items.length === 0 ? <p className="fo-live-small">Gerade nichts Neues. Wünsche und Stimmungen der Kinder erscheinen hier, sobald sie sie schicken.</p> : (
        <ul className="fo-inbox__list">
          {items.map(i => (
            <li key={i.key} data-kind={i.kind} data-low={i.low || undefined} data-new={fresh.has(i.key) || undefined}>
              <span className="fo-inbox__pic" aria-hidden="true">{i.kind === "mood" ? moodFace(i.mood) : i.kind === "redeem" ? <PartyPopper size={22} /> : <Gift size={22} />}</span>
              <span className="fo-inbox__text">
                <strong>{i.title}{fresh.has(i.key) && <em className="fo-inbox__new">neu</em>}</strong>
                {i.body && <small>{i.body}</small>}
                {done[i.key] ? <small role="status"><b>{done[i.key]}</b></small> : (
                  <span className="fo-inbox__acts">
                    {i.kind === "redeem" && <button type="button" className="fo-needs__act" disabled={busy === i.key} onClick={() => redeem(i)}>Eingelöst</button>}
                    <Link className="fo-needs__act fo-needs__act--quiet" href={i.href} onClick={() => ref.current?.close()}>
                      {i.kind === "mood" ? "Stimmung ansehen" : i.kind === "wish" ? "Wunsch beantworten" : "Ansehen"}
                    </Link>
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="fo-button fo-button--primary fo-inbox__ok" onClick={() => ref.current?.close()}>Gesehen</button>
    </dialog>
  );
}
