"use client";
/**
 * "Schnell eintragen": one sentence in, an editable preview out, one tap to save.
 * The preview is the safety net: nothing is written before the parent confirms it, and every guess
 * (person, kind, day, time) can be corrected in place.
 */
import { CalendarDays, CheckSquare, Plus, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { addMinutes, berlinToday, parseQuick, REPEAT_LABEL, TASK_ONLY_REPEATS, type Draft, type Repeat } from "../../lib/quick/parse.ts";
import { announceChange, defaultUntil, deleteEvent, deleteEventSeries, deleteTask, deleteTaskSeries, saveDraft } from "../../lib/live/entries.ts";
import type { LiveFamily } from "../../lib/live/session.ts";

const EXAMPLES = (kid?: string) => kid
  ? [`${kid} Freitag 15 Uhr Schwimmen`, `${kid} Mathe-Hausaufgabe bis Donnerstag`, "Wir Samstag Oma besuchen"]
  : ["Freitag 15 Uhr Zahnarzt", "Wir Samstag Oma besuchen", "Elternabend am 10.12. um 19 Uhr"];

const fmtDay = (ymd: string) => new Intl.DateTimeFormat("de-DE", { timeZone: "UTC", weekday: "short", day: "numeric", month: "numeric" }).format(new Date(`${ymd}T12:00:00Z`));

/** Latest allowed series end: 366 days after the first day (server limit). */
function maxUntil(first: string): string {
  const d = new Date(`${first}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 366);
  return d.toISOString().slice(0, 10);
}

export function QuickAdd({ family }: { family: LiveFamily }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [edits, setEdits] = useState<Partial<Draft>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; undo: () => void } | null>(null);
  const me = family.members.find(m => m.isMe)!;
  const children = family.members.filter(m => m.role === "child");

  const parsed = useMemo(() => parseQuick(text, { children: children.map(c => ({ id: c.personId, name: c.name })), meId: me.personId, now: new Date() }),
    [text, children, me.personId]);
  const draft: Draft = { ...parsed, ...edits };
  const untilDay = draft.repeat && draft.date ? (draft.until ?? defaultUntil(draft.date)) : null;
  // Tasks for everyone (0023): one per person for "family" / "parents"; adults may give themselves tasks too.
  const taskFor = draft.forFamily ? family.members.map(m => m.personId)
    : draft.adultsOnly ? family.members.filter(m => m.role !== "child").map(m => m.personId) : [draft.personId];
  if (draft.kind === "event" && !draft.allDay && draft.start && (!draft.end || draft.end <= draft.start)) draft.end = addMinutes(draft.start, 60);

  const problems = [
    !text.trim() && !edits.title ? "Schreib kurz, was ansteht." : null,
    draft.kind === "event" && !draft.date ? "Bitte einen Tag wählen." : null,
    draft.kind === "event" && !draft.allDay && !draft.start ? "Bitte eine Uhrzeit wählen oder „Ganztägig“." : null,
    draft.title.trim().length === 0 || draft.title.length > 200 ? "Bitte einen Titel mit bis zu 200 Zeichen." : null,
    draft.repeat && !draft.date ? "Für eine Wiederholung bitte den ersten Tag wählen." : null,
    draft.repeat && draft.date && untilDay && (untilDay < draft.date || untilDay > maxUntil(draft.date)) ? "„Wiederholen bis“ muss innerhalb eines Jahres nach dem ersten Tag liegen." : null
  ].filter(Boolean) as string[];

  const open = () => { setText(""); setEdits({}); setError(null); dialog.current?.showModal(); requestAnimationFrame(() => input.current?.focus()); };
  const close = () => dialog.current?.close();
  const set = (patch: Partial<Draft>) => setEdits(e => ({ ...e, ...patch }));
  const who = (id: string, family: boolean) => family ? "Familie" : id === me.personId ? "Du" : children.find(c => c.personId === id)?.name ?? "";

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t); }, [toast]);

  const save = async () => {
    if (problems.length || busy) return;
    setBusy(true); setError(null);
    const res = await saveDraft(draft, taskFor);
    setBusy(false);
    if (!res.ok) { setError(res.message); return; }
    close(); announceChange();
    const when = draft.date ? `${fmtDay(draft.date)}${!draft.allDay && draft.start ? `, ${draft.start}–${draft.end} Uhr` : ""}` : "ohne Datum";
    const ids = res.ok && "ids" in res && res.ids ? res.ids : [res.ok ? res.id : ""], kind = draft.kind, series = !!draft.repeat;
    const repeatText = draft.repeat ? `, ${REPEAT_LABEL[draft.repeat].toLowerCase()} bis ${fmtDay(untilDay!)}` : "";
    setToast({ text: `${kind === "task" ? "Aufgabe" : "Termin"} für ${draft.adultsOnly ? "Eltern" : who(draft.personId, draft.forFamily)}: ${draft.title} (${when}${repeatText})`,
      undo: () => {
        const run = series ? (kind === "task" ? deleteTaskSeries : deleteEventSeries) : (kind === "task" ? deleteTask : deleteEvent);
        void Promise.all(ids.map(id => run(id))).then(() => { announceChange(); setToast(null); });
      } });
  };

  return (
    <>
      <button type="button" className="fo-quick-fab" onClick={open} aria-haspopup="dialog"><Plus size={22} aria-hidden="true" /><span>Eintragen</span></button>
      <dialog ref={dialog} className="fo-quick" aria-labelledby="quick-title" onClose={() => setError(null)}>
        <form method="dialog" onSubmit={e => { e.preventDefault(); void save(); }}>
          <header className="fo-quick__head">
            <h2 id="quick-title"><Sparkles size={18} aria-hidden="true" /> Schnell eintragen</h2>
            <button type="button" className="fo-quick__close" onClick={close} aria-label="Schließen"><X size={20} aria-hidden="true" /></button>
          </header>
          <label htmlFor="quick-text" className="fo-quick__label">Was steht an?</label>
          <input id="quick-text" ref={input} className="fo-quick__input" value={text} autoComplete="off" enterKeyHint="done"
            onChange={e => { setText(e.target.value); setEdits({}); }} placeholder={EXAMPLES(children[0]?.name)[0]} aria-describedby="quick-examples" />
          <div id="quick-examples" className="fo-quick__examples" aria-label="Beispiele">
            {EXAMPLES(children[0]?.name).map(ex => <button type="button" key={ex} onClick={() => { setText(ex); setEdits({}); input.current?.focus(); }}>{ex}</button>)}
          </div>

          {text.trim() && (
            <fieldset className="fo-quick__preview">
              <legend>So wird es eingetragen</legend>
              <div className="fo-quick__row">
                <label htmlFor="quick-who">Für</label>
                <select id="quick-who" value={draft.forFamily ? "family" : draft.adultsOnly && draft.personId === me.personId ? "adults" : draft.personId}
                  onChange={e => set(e.target.value === "family" ? { personId: me.personId, forFamily: true, adultsOnly: false }
                    : e.target.value === "adults" ? { personId: me.personId, forFamily: false, adultsOnly: true }
                    : { personId: e.target.value, forFamily: false, adultsOnly: false })}>
                  <option value={me.personId}>Mich (nur ich sehe es)</option>
                  <option value="adults">Mich (Eltern sehen es)</option>
                  <option value="family">Die ganze Familie</option>
                  {children.map(c => <option key={c.personId} value={c.personId}>{c.name}</option>)}
                </select>
              </div>
              {(
                <div className="fo-quick__kind" role="group" aria-label="Art">
                  <button type="button" aria-pressed={draft.kind === "event"} onClick={() => set({ kind: "event" })}><CalendarDays size={16} aria-hidden="true" />Termin</button>
                  <button type="button" aria-pressed={draft.kind === "task"} onClick={() => set({ kind: "task", allDay: true })}><CheckSquare size={16} aria-hidden="true" />Aufgabe</button>
                </div>
              )}
              {draft.kind === "task" && taskFor.length > 1 && <p className="fo-live-small">Jede Person bekommt die Aufgabe einzeln und hakt sie selbst ab ({taskFor.length} Personen).</p>}
              <div className="fo-quick__row">
                <label htmlFor="quick-titlefield">Titel</label>
                <input id="quick-titlefield" value={draft.title} maxLength={200} onChange={e => set({ title: e.target.value })} />
              </div>
              <div className="fo-quick__row">
                <label htmlFor="quick-date">{draft.kind === "task" ? "Fällig bis" : "Tag"}</label>
                <input id="quick-date" type="date" value={draft.date ?? ""} min={berlinToday(new Date())} onChange={e => set({ date: e.target.value || null })} />
              </div>
              <div className="fo-quick__row">
                <label htmlFor="quick-repeat">Wiederholen</label>
                <select id="quick-repeat" value={draft.repeat ?? ""} onChange={e => set({ repeat: (e.target.value || null) as Repeat | null })}>
                  <option value="">Nicht wiederholen</option>
                  {(Object.keys(REPEAT_LABEL) as Repeat[]).filter(r => draft.kind === "task" || !TASK_ONLY_REPEATS.includes(r)).map(r => <option key={r} value={r}>{REPEAT_LABEL[r]}</option>)}
                </select>
              </div>
              {draft.repeat && draft.date && (
                <div className="fo-quick__row">
                  <label htmlFor="quick-until">Wiederholen bis</label>
                  <input id="quick-until" type="date" value={untilDay ?? ""} min={draft.date} max={maxUntil(draft.date)} onChange={e => set({ until: e.target.value || null })} />
                </div>
              )}
              {draft.kind === "event" && <>
                <label className="fo-quick__check"><input type="checkbox" checked={draft.allDay} onChange={e => set({ allDay: e.target.checked, start: e.target.checked ? null : draft.start ?? "15:00", end: e.target.checked ? null : draft.end })} />Ganztägig</label>
                {!draft.allDay && (
                  <div className="fo-quick__times">
                    <div className="fo-quick__row"><label htmlFor="quick-start">Von</label><input id="quick-start" type="time" value={draft.start ?? ""} onChange={e => set({ start: e.target.value || null })} /></div>
                    <div className="fo-quick__row"><label htmlFor="quick-end">Bis</label><input id="quick-end" type="time" value={draft.end ?? ""} onChange={e => set({ end: e.target.value || null })} /></div>
                  </div>
                )}
              </>}
              {problems.length > 0 && <p className="fo-quick__hint" role="status">{problems[0]}</p>}
            </fieldset>
          )}
          {error && <p className="fo-status fo-status--warning" role="alert">{error}</p>}
          <button type="submit" className="fo-button fo-button--primary fo-quick__save" disabled={!!problems.length || busy} aria-busy={busy}>
            {draft.kind === "task" ? "Aufgabe eintragen" : "Termin eintragen"}
          </button>
        </form>
      </dialog>
      {toast && (
        <div className="fo-quick-toast" role="status">
          <span>{toast.text}</span>
          <button type="button" onClick={toast.undo}>Rückgängig</button>
        </div>
      )}
    </>
  );
}
