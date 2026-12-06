"use client";
/** Big, friendly 4-digit PIN pad for children (44px+ targets, works with VoiceOver and a hardware keyboard). */
import { Delete } from "lucide-react";
import { useEffect, useState } from "react";

export function PinPad({ title, hint, error, onComplete }: { title: string; hint?: string; error?: string | null; onComplete: (pin: string) => void }) {
  const [pin, setPin] = useState("");
  const press = (d: string) => setPin(p => (p.length < 4 ? p + d : p));
  useEffect(() => {
    if (pin.length !== 4) return;
    const t = setTimeout(() => { onComplete(pin); setPin(""); }, 150);
    return () => clearTimeout(t);
  }, [pin, onComplete]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === "Backspace") setPin(p => p.slice(0, -1)); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className="fo-pin">
      <h1 tabIndex={-1}>{title}</h1>
      {hint && <p>{hint}</p>}
      <div className="fo-pin__dots" role="img" aria-label={`${pin.length} von 4 Ziffern eingegeben`}>
        {[0, 1, 2, 3].map(i => <span key={i} data-filled={i < pin.length} />)}
      </div>
      {error && <p className="fo-pin__error" role="alert">{error}</p>}
      <div className="fo-pin__pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(d => <button type="button" key={d} onClick={() => press(d)}>{d}</button>)}
        <span />
        <button type="button" onClick={() => press("0")}>0</button>
        <button type="button" onClick={() => setPin(p => p.slice(0, -1))} aria-label="Letzte Ziffer löschen"><Delete size={22} aria-hidden="true" /></button>
      </div>
    </div>
  );
}
