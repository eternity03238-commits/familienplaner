"use client";
import { RotateCcw } from "lucide-react";
import { useUndo } from "../../lib/live/undo.ts";

/** Short bar above the tab bar after ticking off or reopening: one tap takes it back. */
export function UndoToast() {
  const { offer, undo, busy } = useUndo();
  if (!offer) return null;
  return (
    <div className="fo-undo" role="status">
      <span>„{offer.title}“ {offer.done ? "abgehakt" : "wieder geöffnet"}.</span>
      <button type="button" data-tick onClick={undo} disabled={busy}><RotateCcw size={16} aria-hidden="true" />Rückgängig</button>
    </div>
  );
}
