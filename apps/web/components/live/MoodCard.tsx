"use client";
/**
 * Gefühlsbarometer (Sprint 2, migration 0020): once a day, a face (1–5) and – if the child wants – three short
 * questions. The texts stay private unless the child switches on "Mit Mama und Papa teilen"; parents always see
 * only the face. Nothing here goes to an AI or into a notification.
 */
import { useId, useState } from "react";
import { MOODS, moodFace, saveMood, useMyMoodToday } from "../../lib/live/mood-client.ts";
import { RewardPic } from "./Rewards.tsx";

export function MoodCard() {
  const uid = useId();
  const { entry, reload } = useMyMoodToday();
  const [editing, setEditing] = useState(false);
  const [mood, setMood] = useState<number | null>(null);
  const [good, setGood] = useState(""), [better, setBetter] = useState(""), [think, setThink] = useState("");
  const [shared, setShared] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(false);
  if (entry === undefined) return null;
  const start = (v: number) => {
    setMood(v); setEditing(true); setErr(false);
    if (entry) { setGood(entry.went_well ?? ""); setBetter(entry.do_better ?? ""); setThink(entry.thoughts ?? ""); setShared(entry.shared); }
  };
  const save = async () => {
    if (!mood) return;
    setBusy(true);
    const ok = await saveMood(mood, good, better, think, shared);
    setBusy(false);
    if (!ok) { setErr(true); return; }
    setEditing(false); reload();
  };
  if (entry && !editing) return (
    <section className="fo-kid-plan fo-mood" aria-labelledby={`${uid}-h`}>
      <p className="fo-kid-plan__head" id={`${uid}-h`}><RewardPic art="badge-mood" size={32} /><strong>Dein Tag: {moodFace(entry.mood)}</strong>
        <button type="button" className="fo-live-link" onClick={() => start(entry.mood)}>Ändern</button></p>
      <p className="fo-live-small">{entry.shared ? "Du hast deine Gedanken mit Mama und Papa geteilt." : "Deine Gedanken siehst nur du."}</p>
    </section>
  );
  return (
    <section className="fo-kid-plan fo-mood" aria-labelledby={`${uid}-h`}>
      <p className="fo-kid-plan__head" id={`${uid}-h`}><RewardPic art="badge-mood" size={32} /><strong>Wie war dein Tag?</strong></p>
      <div className="fo-mood__faces" role="radiogroup" aria-label="Wie war dein Tag?">
        {MOODS.map(m => (
          <button key={m.v} type="button" role="radio" aria-checked={mood === m.v} aria-label={m.label} onClick={() => start(m.v)}>
            <span aria-hidden="true">{m.face}</span><small>{m.label}</small>
          </button>
        ))}
      </div>
      {editing && <>
        <p className="fo-live-small">Wenn du magst – alles freiwillig:</p>
        <label htmlFor={`${uid}-g`}>Was lief heute gut?</label>
        <textarea id={`${uid}-g`} rows={2} maxLength={500} value={good} onChange={e => setGood(e.target.value)} />
        <label htmlFor={`${uid}-b`}>Was möchtest du morgen besser machen?</label>
        <textarea id={`${uid}-b`} rows={2} maxLength={500} value={better} onChange={e => setBetter(e.target.value)} />
        <label htmlFor={`${uid}-t`}>Was denkst du gerade?</label>
        <textarea id={`${uid}-t`} rows={2} maxLength={500} value={think} onChange={e => setThink(e.target.value)} />
        <label className="fo-mood__share"><input type="checkbox" checked={shared} onChange={e => setShared(e.target.checked)} />Mit Mama und Papa teilen</label>
        <p className="fo-live-small">{shared ? "Mama und Papa können deine Antworten lesen." : "Mama und Papa sehen nur das Gesicht, nicht deine Antworten."}</p>
        {err && <p className="fo-status fo-status--warning" role="alert">Das hat nicht geklappt. Versuch es gleich noch einmal.</p>}
        <button type="button" className="fo-button fo-button--primary" disabled={busy || !mood} onClick={() => void save()}>Speichern</button>
      </>}
    </section>
  );
}
