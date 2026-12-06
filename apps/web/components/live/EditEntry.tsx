"use client";
/**
 * Change an entry instead of deleting it: title, day, time, place and who sees it (events),
 * title and due date (tasks). Only shown where the server allows it (RPCs in 0011 enforce the rights).
 */
import { Pencil, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { announceChange, setEventAudience, updateEvent, updateTask, type Audience, type Task, setTaskKind } from "../../lib/live/entries.ts";
import { isSchool } from "../../lib/live/kid-plan.ts";
import { berlinDate, timeOf, type CalEvent } from "../../lib/live/google-client.ts";

const AUDIENCE: { id: Audience; label: string }[] = [
  { id: "private", label: "Nur ich" }, { id: "adults", label: "Eltern" }, { id: "family", label: "Alle" }
];

/** Modal that opens itself when mounted; the parent mounts it only while editing. */
function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="fo-quick" onClose={onClose} aria-label={label}>{children}</dialog>;
}

export function EditEventButton({ event, mine }: { event: CalEvent; mine: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="fo-live-icon" aria-label={`${event.title} bearbeiten`} onClick={() => setOpen(true)}><Pencil size={16} aria-hidden="true" /></button>
      {open && <Modal label="Termin bearbeiten" onClose={() => setOpen(false)}><EventForm event={event} mine={mine} done={() => setOpen(false)} /></Modal>}
    </>
  );
}

function EventForm({ event, mine, done }: { event: CalEvent; mine: boolean; done: () => void }) {
  const uid = useId();
  const [title, setTitle] = useState(event.title);
  const [allDay, setAllDay] = useState(event.allDay);
  const [date, setDate] = useState(event.allDay ? event.date ?? "" : berlinDate(event.startsAt!));
  const [start, setStart] = useState(event.allDay ? "15:00" : timeOf(event.startsAt!));
  const [end, setEnd] = useState(event.allDay ? "16:00" : timeOf(event.endsAt!));
  const [location, setLocation] = useState(event.location ?? "");
  const initial = (event.visibility === "adults" || event.visibility === "family" ? event.visibility : "private") as Audience;
  const [audience, setAudience] = useState<Audience>(initial);
  const [series, setSeries] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problem = !title.trim() ? "Bitte einen Titel eingeben." : !date ? "Bitte einen Tag wählen." : !allDay && (!start || !end || end <= start) ? "„Bis“ muss nach „Von“ liegen." : null;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (problem || busy) return;
    setBusy(true); setError(null);
    const r = await updateEvent(event.id, { title: title.trim(), allDay, date, start: allDay ? null : start, end: allDay ? null : end, location, audience });
    // "Für die ganze Serie": only who sees it is copied to the other dates; times stay per date.
    const r2 = r.ok && series && event.seriesId && audience !== initial ? await setEventAudience(event.id, audience, true) : r;
    setBusy(false);
    if (!r.ok || !r2.ok) { setError(!r.ok ? r.message : (r2 as { message: string }).message); return; }
    announceChange(); done();
  };
  return (
    <form onSubmit={submit} noValidate>
      <div className="fo-quick__head"><h2>Termin bearbeiten</h2><button type="button" className="fo-quick__close" aria-label="Schließen" onClick={done}><X size={20} aria-hidden="true" /></button></div>
      <div className="fo-quick__row"><label htmlFor={`${uid}-t`}>Titel</label><input id={`${uid}-t`} value={title} maxLength={200} onChange={e => setTitle(e.target.value)} /></div>
      <div className="fo-quick__row"><label htmlFor={`${uid}-d`}>Tag</label><input id={`${uid}-d`} type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
      <label className="fo-quick__check"><input type="checkbox" checked={allDay} onChange={e => setAllDay(e.target.checked)} />Ganztägig</label>
      {!allDay && <div className="fo-quick__times">
        <div className="fo-quick__row"><label htmlFor={`${uid}-s`}>Von</label><input id={`${uid}-s`} type="time" value={start} onChange={e => setStart(e.target.value)} /></div>
        <div className="fo-quick__row"><label htmlFor={`${uid}-e`}>Bis</label><input id={`${uid}-e`} type="time" value={end} onChange={e => setEnd(e.target.value)} /></div>
      </div>}
      <div className="fo-quick__row"><label htmlFor={`${uid}-l`}>Ort</label><input id={`${uid}-l`} value={location} maxLength={200} placeholder="optional" onChange={e => setLocation(e.target.value)} /></div>
      {mine && <fieldset className="fo-edit-aud">
        <legend>Wer sieht das?</legend>
        <div className="fo-live-segment">
          {AUDIENCE.map(a => <label key={a.id}><input type="radio" name={`${uid}-a`} checked={audience === a.id} onChange={() => setAudience(a.id)} /><span>{a.label}</span></label>)}
        </div>
        {event.seriesId && audience !== initial && <label className="fo-quick__check"><input type="checkbox" checked={series} onChange={e => setSeries(e.target.checked)} />Für alle Termine dieser Serie</label>}
      </fieldset>}
      {problem && <p className="fo-quick__hint" role="status">{problem}</p>}
      {error && <p className="fo-status fo-status--warning" role="alert">{error}</p>}
      <button type="submit" className="fo-button fo-button--primary fo-quick__save" disabled={!!problem || busy} aria-busy={busy}>Änderungen speichern</button>
    </form>
  );
}

export function EditTaskButton({ task }: { task: Task }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="fo-live-icon" aria-label={`${task.title} bearbeiten`} onClick={() => setOpen(true)}><Pencil size={16} aria-hidden="true" /></button>
      {open && <Modal label="Aufgabe bearbeiten" onClose={() => setOpen(false)}><TaskForm task={task} done={() => setOpen(false)} /></Modal>}
    </>
  );
}

function TaskForm({ task, done }: { task: Task; done: () => void }) {
  const uid = useId();
  const [title, setTitle] = useState(task.title);
  const [due, setDue] = useState(task.dueOn ?? "");
  const startKind = (isSchool(task) ? "school" : "routine") as "school" | "routine";
  const [kind, setKind] = useState<"school" | "routine">(startKind);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true); setError(null);
    const r = await updateTask(task.id, title.trim(), due || null);
    const k = r.ok && kind !== startKind ? await setTaskKind(task.id, kind, true) : r;
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    if (!k.ok) { setError(k.message); return; }
    announceChange(); done();
  };
  return (
    <form onSubmit={submit} noValidate>
      <div className="fo-quick__head"><h2>Aufgabe bearbeiten</h2><button type="button" className="fo-quick__close" aria-label="Schließen" onClick={done}><X size={20} aria-hidden="true" /></button></div>
      <div className="fo-quick__row"><label htmlFor={`${uid}-t`}>Titel</label><input id={`${uid}-t`} value={title} maxLength={200} onChange={e => setTitle(e.target.value)} /></div>
      <div className="fo-quick__row"><label htmlFor={`${uid}-d`}>Fällig bis</label><input id={`${uid}-d`} type="date" value={due} onChange={e => setDue(e.target.value)} /></div>
      <fieldset className="fo-quick__row">
        <legend>Art</legend>
        <div className="fo-live-segment">
          <label><input type="radio" name={`${uid}-k`} checked={kind === "school"} onChange={() => setKind("school")} /><span>Schule</span></label>
          <label><input type="radio" name={`${uid}-k`} checked={kind === "routine"} onChange={() => setKind("routine")} /><span>Routine</span></label>
        </div>
      </fieldset>
      <p className="fo-live-small">Leer lassen heißt: ohne Frist.</p>
      {!title.trim() && <p className="fo-quick__hint" role="status">Bitte einen Titel eingeben.</p>}
      {error && <p className="fo-status fo-status--warning" role="alert">{error}</p>}
      <button type="submit" className="fo-button fo-button--primary fo-quick__save" disabled={!title.trim() || busy} aria-busy={busy}>Änderungen speichern</button>
    </form>
  );
}
