"use client";
/**
 * Child task list, task sheet and focus timer (Sprint 2 feedback).
 * - Row: the round check on the left ticks off (own 44 px target); tapping the text opens the task sheet.
 * - Sheet: what, until when, "So gehst du vor" (learning-method tips), timer, big "Erledigt".
 * - Timer: starts in a full-screen focus view (big ring); minimised it stays as a dock above the tab bar on every
 *   page. At the end: chime + vibration in the app and a push from the server (also in the background).
 */
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, Circle, GraduationCap, Pause, Play, Sparkles, Timer as TimerIcon, X } from "lucide-react";
import { announceChange, setTaskDone, type Task } from "../../lib/live/entries.ts";
import { offerUndo } from "../../lib/live/undo.ts";
import { dayLabel } from "../../lib/live/google-client.ts";
import { tipsFor } from "../../lib/live/task-tips.ts";
import { RULE_LABEL } from "../../lib/live/parent-tasks.ts";
import { addMinutes, chime, formatLeft, pauseTimer, resumeTimer, startTimer, stopTimer, suggestMinutes, useTimer, type TimerState } from "../../lib/live/timer.ts";
import { topicParts, useExamTopics } from "../../lib/live/exam-topics.ts";
import Link from "next/link";
import { Art, taskArt } from "./CoachArt.tsx";
import { coachFor } from "./LearningCoach.tsx";

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export function dueHint(dueOn: string | null, today: string): string {
  if (!dueOn) return "wenn du Zeit hast";
  if (dueOn < today) return `war bis ${dayLabel(dueOn)} fällig`;
  if (dueOn === today) return "heute";
  if (dueOn === addDays(today, 1)) return "bis morgen";
  return `bis ${dayLabel(dueOn)}`;
}

/** Missions: check on the left ticks off (with a short sparkle), the rest of the row opens the task sheet. */
export function MissionList({ tasks, today, school = false, openId }: { tasks: Task[]; today: string; school?: boolean; openId?: string }) {
  const [party, setParty] = useState<string | null>(null);
  const [open, setOpen] = useState<Task | null>(() => (openId ? tasks.find(t => t.id === openId) ?? null : null));
  const { timer } = useTimer();
  const toggle = (t: Task) => {
    setParty(t.id);
    void setTaskDone(t.id, !t.done).then(r => { if (r.ok) offerUndo(t.id, t.title, !t.done); setTimeout(() => { setParty(null); if (r.ok) announceChange(); }, r.ok && !t.done ? 700 : 0); });
  };
  return (
    <>
      <ul className={`fo-kid-missions fo-kid-missions--v2${school ? " fo-kid-missions--school" : ""}`}>
        {tasks.map(t => {
          const done = t.done || party === t.id;
          return (
            <li key={t.id} data-done={done} data-party={party === t.id}>
              <button type="button" className="fo-kid-check" data-tick onClick={() => toggle(t)} aria-pressed={t.done} aria-label={t.done ? `„${t.title}“ wieder öffnen` : `„${t.title}“ abhaken`}>
                {done ? <CheckCircle2 size={30} aria-hidden="true" /> : <Circle size={30} aria-hidden="true" />}
                {party === t.id && <><Sparkles className="fo-kid-sparkle" size={22} aria-hidden="true" />{!t.done && <span className="fo-kid-plusone" aria-hidden="true">+1 ★</span>}</>}
              </button>
              <button type="button" className="fo-kid-open" onClick={() => setOpen(t)} aria-haspopup="dialog">
                <strong>{t.title}</strong>
                <small>{t.done ? "Geschafft!" : t.seriesId && t.recurrence ? (RULE_LABEL[t.recurrence] ?? "wiederkehrend") : dueHint(t.dueOn, today)}{timer?.taskId === t.id ? " · ⏱ läuft" : ""}</small>
              </button>
            </li>
          );
        })}
      </ul>
      {open && <TaskSheet task={open} today={today} onClose={() => setOpen(null)} />}
    </>
  );
}

/** The task sheet: what and until when, how to go about it, timer, "Erledigt". */
function TaskSheet({ task, today, onClose }: { task: Task; today: string; onClose: () => void }) {
  const tips = tipsFor({ title: task.title, subject: task.subject, source: task.source, kind: task.kind, seriesId: task.seriesId });
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  const [busy, setBusy] = useState(false);
  const done = () => { setBusy(true); void setTaskDone(task.id, !task.done).then(r => { setBusy(false); if (r.ok) { offerUndo(task.id, task.title, !task.done); announceChange(); onClose(); } }); };
  const pick = suggestMinutes(task.title);
  const coach = coachFor(task, today);
  return (
    <dialog ref={ref} className="fo-sheet" aria-labelledby="sheet-title" onClose={onClose} onCancel={onClose}>
      <div className="fo-sheet__head">
        <h2 id="sheet-title">{task.title}</h2>
        <button type="button" className="fo-live-icon" aria-label="Schließen" onClick={() => ref.current?.close()}><X size={20} aria-hidden="true" /></button>
      </div>
      <div className="fo-sheet__art"><Art id={taskArt(task)} size="card" eager /></div>
      <p className="fo-live-small">{task.done ? "Schon erledigt ✓" : `Fällig ${dueHint(task.dueOn, today)}`}{task.subject ? ` · ${task.subject}` : ""}</p>
      {!task.done && (coach.primary || coach.special) && (
        <Link className="fo-button fo-button--primary fo-sheet__coach" href={`/explore/lernen?aufgabe=${task.id}`}>
          <GraduationCap size={18} aria-hidden="true" />Mit Lerncoach starten</Link>)}
      {task.planEventId && <StepTopic eventId={task.planEventId} />}
      {task.details && <div className="fo-topic"><p className="fo-topic__head">Aus deinem Heft</p><p>{task.details}</p></div>}
      <section aria-labelledby="sheet-how" className="fo-sheet__how">
        <h3 id="sheet-how">So gehst du vor <small>· {tips.method}</small></h3>
        <ol>{tips.steps.map(s => <li key={s}>{s}</li>)}</ol>
      </section>
      {!task.done && (
        <section aria-labelledby="sheet-timer">
          <h3 id="sheet-timer"><TimerIcon size={18} aria-hidden="true" /> Timer</h3>
          <div className="fo-kid-timerpick" role="group" aria-label="Wie lange?">
            {[10, 15, 20, 25, 30].map(m => (
              <button key={m} type="button" data-suggested={m === pick} onClick={() => { startTimer(task.id, task.title, m); ref.current?.close(); }}>{m} Min</button>
            ))}
          </div>
        </section>
      )}
      <button type="button" data-tick className={`fo-button ${task.done ? "fo-button--secondary" : "fo-button--primary"} fo-sheet__done`} disabled={busy} onClick={done}>
        {task.done ? "Wieder öffnen" : <><CheckCircle2 size={20} aria-hidden="true" />Erledigt</>}
      </button>
    </dialog>
  );
}

/**
 * Running timer on every child page: focus view (full screen) or dock above the tab bar. Opens itself when a
 * timer starts and when time is up (chime). Never hidden behind the app bar.
 */
export function TimerDock() {
  const { timer, left } = useTimer();
  const [focus, setFocus] = useState(true);
  const started = useRef<string | null>(null), rang = useRef<string | null>(null);
  const over = !!timer && left === 0;
  const key = timer ? `${timer.taskId}:${timer.minutes}` : null;
  useEffect(() => {
    if (!key) return;
    if (started.current !== key) { started.current = key; setFocusSoon(setFocus, true); }
    if (over && rang.current !== key) { rang.current = key; chime(); setFocusSoon(setFocus, true); }
  }, [key, over]);
  if (!timer) return null;
  return focus ? <FocusView timer={timer} left={left} over={over} onMinimise={() => setFocus(false)} /> : <Dock timer={timer} left={left} over={over} onOpen={() => setFocus(true)} />;
}
// State change from an effect is deferred (no cascading render inside the effect body).
const setFocusSoon = (set: (v: boolean) => void, v: boolean) => { queueMicrotask(() => set(v)); };

function Ring({ part, size }: { part: number; size: number }) {
  const r = 44, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className="fo-timer-ring" aria-hidden="true">
      <circle cx="50" cy="50" r={r} className="fo-timer-ring__track" />
      <circle cx="50" cy="50" r={r} className="fo-timer-ring__bar" strokeDasharray={`${c * Math.max(0, Math.min(1, part))} ${c}`} />
    </svg>
  );
}

function Controls({ timer, over, big }: { timer: TimerState; over: boolean; big?: boolean }) {
  const paused = timer.pausedLeftMs !== null;
  const finish = () => void setTaskDone(timer.taskId, true).then(r => { stopTimer(); if (r.ok) announceChange(); });
  if (over) return (
    <div className="fo-timer-actions">
      <button type="button" className="fo-button fo-button--primary" onClick={finish}><CheckCircle2 size={20} aria-hidden="true" />Geschafft – abhaken</button>
      <button type="button" className="fo-button fo-button--secondary" onClick={() => addMinutes(timer, 5)}>5 Min mehr</button>
      <button type="button" className="fo-button fo-button--quiet" onClick={stopTimer}>Timer beenden</button>
    </div>
  );
  return (
    <div className="fo-timer-actions" data-big={big}>
      <button type="button" className="fo-button fo-button--secondary" onClick={() => (paused ? resumeTimer(timer) : pauseTimer(timer))}>
        {paused ? <><Play size={18} aria-hidden="true" />Weiter</> : <><Pause size={18} aria-hidden="true" />Pause</>}</button>
      <button type="button" className="fo-button fo-button--secondary" onClick={() => addMinutes(timer, 5)}>+5 Min</button>
      <button type="button" className="fo-button fo-button--primary" onClick={finish}><CheckCircle2 size={18} aria-hidden="true" />Fertig</button>
    </div>
  );
}

function FocusView({ timer, left, over, onMinimise }: { timer: TimerState; left: number; over: boolean; onMinimise: () => void }) {
  const total = timer.minutes * 60_000;
  const notify = typeof Notification !== "undefined" && Notification.permission !== "granted";
  return (
    <section className="fo-focus" data-over={over} role="dialog" aria-modal="true" aria-labelledby="focus-title" aria-live="polite">
      <button type="button" className="fo-focus__min" onClick={onMinimise} aria-label="Timer verkleinern"><ChevronDown size={26} aria-hidden="true" /></button>
      <p className="fo-focus__label">{over ? "Zeit um!" : timer.pausedLeftMs !== null ? "Pause" : "Konzentriert dranbleiben"}</p>
      <h2 id="focus-title" className="fo-focus__title">{timer.title}</h2>
      <div className="fo-focus__clock">
        <Ring part={over ? 1 : (total - left) / total} size={240} />
        <span className="fo-focus__time">{over ? "⏰" : formatLeft(left)}</span>
      </div>
      <Controls timer={timer} over={over} big />
      {notify && !over && <p className="fo-live-small fo-focus__hint">Damit der Alarm auch kommt, wenn die App zu ist: im Profil „Mitteilungen“ einschalten.</p>}
    </section>
  );
}

function Dock({ timer, left, over, onOpen }: { timer: TimerState; left: number; over: boolean; onOpen: () => void }) {
  const total = timer.minutes * 60_000;
  return (
    <div className="fo-timer-dock" data-over={over} aria-live="polite">
      <button type="button" className="fo-timer-dock__open" onClick={onOpen} aria-label={`Timer öffnen: ${timer.title}`}>
        <span className="fo-timer-dock__ring"><Ring part={over ? 1 : (total - left) / total} size={44} /></span>
        <span className="fo-timer-dock__text"><strong>{over ? "Zeit um!" : formatLeft(left)}</strong><small>{timer.title}</small></span>
      </button>
      {!over && <button type="button" className="fo-live-icon" aria-label={timer.pausedLeftMs !== null ? "Weiter" : "Pause"} onClick={() => (timer.pausedLeftMs !== null ? resumeTimer(timer) : pauseTimer(timer))}>
        {timer.pausedLeftMs !== null ? <Play size={20} aria-hidden="true" /> : <Pause size={20} aria-hidden="true" />}</button>}
      <button type="button" className="fo-live-icon" aria-label="Timer beenden" onClick={stopTimer}><X size={20} aria-hidden="true" /></button>
    </div>
  );
}

/** In a learning step: the full topic of its test under the short title. */
function StepTopic({ eventId }: { eventId: string }) {
  const topic = useExamTopics([eventId])[eventId];
  if (!topic) return null;
  const parts = topicParts(topic);
  return (
    <div className="fo-topic">
      <p className="fo-topic__head">Was drankommt</p>
      {parts.length > 1 ? <ul>{parts.map((p, i) => <li key={i}>{p}</li>)}</ul> : <p>{topic}</p>}
    </div>
  );
}
