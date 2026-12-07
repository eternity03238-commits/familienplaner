"use client";
/** „Rückgängig“ nach Abhaken oder Wieder-Öffnen: ein versehentlicher Tipp lässt sich sofort zurücknehmen. */
import { useEffect, useState } from "react";
import { announceChange, setTaskDone } from "./entries.ts";

export interface UndoOffer { id: string; title: string; done: boolean; at: number }
const EVENT = "familyos:undo";

/** Call after setTaskDone succeeded: `done` is the new state. */
export function offerUndo(id: string, title: string, done: boolean) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<UndoOffer>(EVENT, { detail: { id, title, done, at: Date.now() } }));
}

export function useUndo(ms = 8000) {
  const [offer, setOffer] = useState<UndoOffer | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setOffer((e as CustomEvent<UndoOffer>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  useEffect(() => {
    if (!offer) return;
    const t = setTimeout(() => setOffer(cur => (cur === offer ? null : cur)), ms);
    return () => clearTimeout(t);
  }, [offer, ms]);
  const undo = () => {
    if (!offer || busy) return;
    setBusy(true);
    void setTaskDone(offer.id, !offer.done).then(r => { setBusy(false); if (r.ok) { setOffer(null); announceChange(); } });
  };
  return { offer, undo, busy, dismiss: () => setOffer(null) };
}
