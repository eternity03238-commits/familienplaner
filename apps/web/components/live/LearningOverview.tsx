"use client";
/**
 * Lernen (parents, migration 0030): what the children did with the Lerncoach – per child, help requests first,
 * then running journeys with deadline, confirmed steps and checked results, finished ones folded away.
 * Weekly load = active learning minutes of journeys touched since Monday + deadlines in the next 7 days.
 * Never shown: the child's self-assessment (private) – and no scores, rankings or comparisons between children.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { learning } from "@familyos/planning";
import { getSupabase } from "../../lib/supabase/browser.ts";
import { berlinDate } from "../../lib/live/google-client.ts";
import type { LiveFamily } from "../../lib/live/session.ts";
import { Art, methodArt, taskArt } from "./CoachArt.tsx";
import { parentTip } from "../../lib/live/parent-tip.ts";
import { weekLoad, addDays, plannedSessions, type JourneyRow } from "../../lib/live/learning-overview.ts";
import { useTasks, type Task } from "../../lib/live/entries.ts";

const STATE: Record<string, string> = { proposed: "Vorgeschlagen", accepted: "Angenommen", in_progress: "Läuft", paused: "Pause", completed: "Fertig", cancelled: "Abgebrochen" };
const dueText = (d: string | null, today: string) => !d ? "ohne Frist" : d === today ? "heute fällig" : d === addDays(today, 1) ? "morgen fällig"
  : d < today ? "Frist vorbei" : `fällig ${new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`))}`;
const methodTitle = (id: string) => (learning.METHODS as Record<string, { title: string } | undefined>)[id]?.title
  ?? ({ fractions: "Brüche üben", reading: "Sachtext lesen", moewenflug: "Möwenflug" } as Record<string, string>)[id] ?? "Lernweg";

function useOverview() {
  const [rows, setRows] = useState<JourneyRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = getSupabase(); if (!sb) { if (alive) setRows([]); return; }
      const { data, error } = await sb.rpc("learning_overview");
      if (!alive) return;
      if (error) { setFailed(true); setRows([]); } else setRows((data as JourneyRow[] | null) ?? []);
    })();
    return () => { alive = false; };
  }, []);
  return { rows, failed };
}

export function LearningOverview({ family }: { family: LiveFamily }) {
  const kids = family.members.filter(m => m.role === "child");
  const { rows, failed } = useOverview();
  const { tasks } = useTasks();
  const today = berlinDate(new Date());
  return (
    <div className="fo-live">
      <header className="fo-coach-hero">
        <Art id="parent-coach" size="hero" eager />
        <h1>Woran lernen die Kinder?</h1>
        <p>Schritte, geprüfte Aufgaben, geplante Lernzeiten und Bitten um Hilfe. Ihre Selbsteinschätzung bleibt bei ihnen.</p>
      </header>
      {failed && <p className="fo-live-small" role="status">Die Lernwege konnten gerade nicht geladen werden. Später noch einmal öffnen.</p>}
      {rows === null ? <p className="fo-live-small" role="status">Wird geladen …</p> : <>
        {!rows.length && !failed && <p className="fo-live-small">Noch keine Lernwege. Die Kinder starten den Lerncoach bei einer Aufgabe mit „Mit Lerncoach starten“ oder unter „Lernen“.</p>}
        {kids.map(k => <ChildBlock key={k.personId} name={k.name} rows={rows.filter(r => r.child_person_id === k.personId)} all={rows} id={k.personId} today={today} planned={plannedSessions(tasks, k.personId, today)} />)}
      </>}
      <p className="fo-live-small"><Link className="fo-live-link" href="/command">‹ Zurück zur Übersicht</Link></p>
    </div>
  );
}

function ChildBlock({ name, rows, all, id, today, planned }: { name: string; rows: JourneyRow[]; all: JourneyRow[]; id: string; today: string; planned: Task[] }) {
  const load = weekLoad(all, id, today, planned);
  const help = rows.filter(r => r.asked_parent && r.state !== "completed" && r.state !== "cancelled");
  const open = rows.filter(r => !help.includes(r) && r.state !== "completed" && r.state !== "cancelled")
    .sort((a, b) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999"));
  const done = rows.filter(r => r.state === "completed" || r.state === "cancelled");
  return (
    <section className="fo-coach-card fo-learn-child" aria-labelledby={`learn-${id}`}>
      <h2 id={`learn-${id}`}>{name}</h2>
      <dl className="fo-stats" aria-label={`${name}: diese Woche`}>
        <div><dt>Lernzeit</dt><dd>{load.minutes} Min.</dd></div>
        <div><dt>Schritte</dt><dd>{load.steps}</dd></div>
        <div><dt>Anstehend 7 Tage</dt><dd>{load.deadlines}</dd></div>
      </dl>
      {!rows.length && <p className="fo-live-small">{name} hat noch keinen Lernweg begonnen.</p>}
      {planned.length > 0 && <><h3 className="fo-learn-sub">Geplant in den nächsten 7 Tagen</h3>
        <ul className="fo-learn-list">{planned.map(t => <li key={t.id} className="fo-learn-item fo-learn-item--row"><Art id={taskArt(t)} size="thumb" />
          <div className="fo-learn-item__head"><strong>{t.title}</strong><span className="fo-status">{dueText(t.dueOn, today).replace("fällig ", "")}</span></div></li>)}</ul></>}
      {help.length > 0 && <><h3 className="fo-learn-sub">Möchte Hilfe</h3><ul className="fo-learn-list">{help.map(r => <JourneyItem key={r.task_id} r={r} today={today} help />)}</ul></>}
      {open.length > 0 && <><h3 className="fo-learn-sub">Läuft gerade</h3><ul className="fo-learn-list">{open.map(r => <JourneyItem key={r.task_id} r={r} today={today} />)}</ul></>}
      {done.length > 0 && <details className="fo-learn-done"><summary>Abgeschlossen ({done.length})</summary>
        <ul className="fo-learn-list">{done.map(r => <JourneyItem key={r.task_id} r={r} today={today} />)}</ul></details>}
    </section>
  );
}

function JourneyItem({ r, today, help = false }: { r: JourneyRow; today: string; help?: boolean }) {
  const pct = r.steps_total ? Math.round((r.steps_done / r.steps_total) * 100) : 0;
  return (
    <li className="fo-learn-item">
      <div className="fo-learn-item__head">
        <Art id={methodArt(r.method_id, null)} size="thumb" />
        <strong>{r.task_title}</strong>
        <span className={`fo-status${r.asked_parent && r.state !== "completed" ? " fo-status--warning" : r.state === "completed" ? " fo-status--success" : ""}`}>
          {r.asked_parent && r.state !== "completed" ? "Bittet um Hilfe" : STATE[r.state] ?? r.state}</span>
      </div>
      <small className="fo-live-small">{methodTitle(r.method_id)} · {dueText(r.due_on, today)}{r.active_minutes ? ` · ${r.active_minutes} Min.` : ""}</small>
      <div className="fo-learn-bar" role="progressbar" aria-valuemin={0} aria-valuemax={r.steps_total} aria-valuenow={r.steps_done}
        aria-label={`${r.steps_done} von ${r.steps_total} Schritten bestätigt`}><span style={{ inlineSize: `${pct}%` }} /></div>
      <small className="fo-live-small">
        {r.steps_done} von {r.steps_total} Schritten bestätigt{r.steps_skipped ? `, ${r.steps_skipped} übersprungen` : ""}
        {r.checked_total ? ` · ${r.checked_correct} von ${r.checked_total} geprüften Aufgaben richtig` : ""}
      </small>
      {help && <p className="fo-coach-helprow"><Art id="help" size="thumb" /><span>{parentTip(r.task_title)}</span></p>}
    </li>
  );
}
