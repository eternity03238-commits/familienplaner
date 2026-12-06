"use client";
/**
 * Lerncoach (Explore › Lernen, Auftrag 6.12.2026): aus „Was muss ich heute machen?“ wird „Ich weiß, wie ich anfangen
 * kann.“ One paper card, ONE visible action per step; back, skip, help, pause and resume on every card; the task can
 * always be finished directly. Paths: Brüche (checked by subject logic), Textdetektiv (help sticks to the chosen
 * passage), Englisch (Möwenflug, opens only when configured), every released method generically.
 * Saved locally after each action (offline, reload). Self-check and checked results stay apart. Reviews and parent
 * help are created only after the child confirms. No raw answers or free text leave the device; the server copy holds
 * counts only, and the self-check there stays private to the child (migration 0030).
 * Pictures: the 35 original illustrations (lib/art/coach-art.ts), decorative next to their text, so alt="".
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, BookOpen, Brain, CalendarDays, Check, ChevronLeft, HandHelping, Heart, Lightbulb, Pause, PenLine, Play, RefreshCw, Search, SkipForward, Timer, Users, X } from "lucide-react";
import { learning } from "@familyos/planning";
import { addTaskByChild, announceChange, setTaskDone, useTasks, type Task } from "../../lib/live/entries.ts";
import { notifyRequest } from "../../lib/live/push-client.ts";
import { askCoach, clearJourney, MOEWEN_ENABLED, MOEWEN_URL, stepsFor, useJourney, useLearningRecords } from "../../lib/live/coach-client.ts";
import { berlinDate } from "../../lib/live/google-client.ts";
import type { LiveFamily } from "../../lib/live/session.ts";
import { KidRewards } from "./Rewards.tsx";
import type { CoachArtId } from "../../lib/art/coach-art.ts";
import { Art, ArtField, artTone, methodArt, SKILLS, taskArt } from "./CoachArt.tsx";

const { METHODS, recommend, recommendable } = learning;
type MethodId = learning.MethodId;
type Rec = learning.Recommendation;

/** Lernziel (SPEC step 2): the six goals a child can confirm; the method follows the goal. */
const GOALS: { v: learning.GoalType; label: string }[] = [
  { v: "remember", label: "Merken" }, { v: "understand", label: "Verstehen" }, { v: "apply", label: "Anwenden" },
  { v: "produce", label: "Text schreiben" }, { v: "plan", label: "Projekt planen" }, { v: "correct", label: "Korrigieren" },
];
const SELF: { v: learning.SelfCheck; label: string }[] = [{ v: "new", label: "Neu für mich" }, { v: "some", label: "Etwas bekannt" }, { v: "sure", label: "Sicher" }];

export function coachFor(t: Pick<Task, "title" | "subject" | "details" | "kind" | "seriesId" | "dueOn" | "planEventId">, today: string): Rec {
  return recommend({ title: t.title, subject: t.subject, details: t.details, kind: t.kind, isRoutine: !!t.seriesId && t.kind !== "school", dueOn: t.dueOn, isExamStep: !!t.planEventId }, { today });
}

/** /explore/lernen: with ?aufgabe=<id> the journey for that task, otherwise the method library and running journeys. */
export function LearningCoach({ family, taskId, focus = false }: { family: LiveFamily; taskId: string | null; focus?: boolean }) {
  const { loading, tasks } = useTasks();
  const me = family.members.find(m => m.isMe)!;
  const task = taskId ? tasks.find(t => t.id === taskId && t.childId === me.personId) : undefined;
  if (focus && !taskId) return <div className="fo-live"><FocusMode title="Fokuszeit" action="Such dir eine Aufgabe aus und arbeite nur daran." minutes={15} closeHref="/explore/lernen" /></div>;
  if (!taskId) return <Library tasks={tasks.filter(t => t.childId === me.personId && !t.done)} all={tasks.filter(t => t.childId === me.personId)} />;
  if (loading) return <p className="fo-live-small" role="status">Wird geladen …</p>;
  // Missing, deleted or someone else's task: back to the overview (the database decides what is visible).
  if (!task) return <div className="fo-live"><p className="fo-kid-cheer">Diese Aufgabe gibt es nicht mehr.</p><Link className="fo-live-link" href="/explore/schule">Zu meinen Aufgaben</Link></div>;
  return <Coach task={task} family={family} />;
}

function Coach({ task, family }: { task: Task; family: LiveFamily }) {
  const today = berlinDate(new Date());
  const rec = useMemo(() => coachFor(task, today), [task, today]);
  const specialFor = useCallback((mid: string) => (mid === rec.primary ? rec.special : null), [rec]);
  const { journey, dispatch, start, reset } = useJourney(task.id, specialFor);
  const [method, setMethod] = useState<MethodId | null>(rec.primary);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [focusOn, setFocusOn] = useState(false);
  const [goal, setGoal] = useState<learning.GoalType | null>(rec.goal);
  const [before, setBefore] = useState<learning.SelfCheck | null>(null);
  const finishTask = () => void setTaskDone(task.id, true).then(r => { if (r.ok) { dispatch({ t: "complete" }); announceChange(); setDoneMsg("Aufgabe erledigt. Stark!"); } });

  if (doneMsg || task.done) return (
    <div className="fo-live"><section className="fo-coach-card" aria-live="polite"><Art id="home-progress" size="hero" /><h1>{doneMsg ?? "Schon erledigt ✓"}</h1>
      <Link className="fo-button fo-button--primary" href="/explore/schule">Zurück zu meinen Aufgaben</Link></section></div>);

  // Intro: suggestion with reason, alternatives, direct completion – nothing is forced.
  if (!journey || journey.state === "completed" || journey.state === "cancelled") {
    const m = method ? METHODS[method] : null;
    const special = method === rec.primary ? rec.special : null;
    const steps = method ? stepsFor(method, special) : [];
    const strategy = special === "moewenflug-flashcards" ? "In Möwenflug üben" : special === "moewenflug-lighthouse" ? "Testvorbereitung im Leuchtturm" : special === "fractions" ? "Brüche verstehen" : m?.title ?? "";
    return (
      <div className="fo-live fo-lc">
        <LcBar back="/explore/schule" title={task.subject ?? "Lerncoach"} />
        <section className="fo-lc-task" data-tone={artTone(taskArt(task))}>
          <h1>{task.title}</h1>
          {task.dueOn && <p><CalendarDays size={18} aria-hidden="true" />{dueText(task.dueOn, today)}</p>}
        </section>
        {m ? <section className="fo-lc-card" aria-labelledby="coach-intro">
          <h2 id="coach-intro">Deine Lernstrategie</h2>
          <div className="fo-lc-strategy" data-tone={artTone(methodArt(method, special) ?? taskArt(task))}>
            <Art id={methodArt(method, special) ?? taskArt(task)} size="card" eager />
            <span><strong>{strategy}</strong><small>{method === rec.primary ? rec.reason : m.short}</small></span>
          </div>
          {rec.warnings.map(w => <p key={w} className="fo-status fo-status--warning">{w}</p>)}
          <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={() => { start(method!, steps.length ? steps : ["s"], special); if (before) dispatch({ t: "self", when: "before", value: before }); }}>
            Lernweg starten</button>
          <small className="fo-lc-note">Etwa {m.minutes} Minuten · du kannst jederzeit pausieren</small>
          {!special && <StartHelp task={task} method={m} />}
        </section> : <section className="fo-lc-card"><h2 id="coach-intro">Direkt loslegen</h2><p>{rec.reason}</p></section>}
        {m && !special?.startsWith("moewenflug") && <section className="fo-lc-card" aria-labelledby="coach-plan">
          <h2 id="coach-plan">Dein Lernweg heute</h2>
          <PathList goals={special === "fractions" ? FRACTION_GOALS : m.steps.map(x => x.goal)} minutes={m.minutes} />
        </section>}
        <details className="fo-lc-more"><summary>Ziel, Selbstcheck und andere Methoden</summary>
          {m && !special?.startsWith("moewenflug") && special !== "fractions" && <fieldset className="fo-coach-goal"><legend>Dein Ziel heute</legend>
            <div className="fo-coach-choices">{GOALS.map(g => <button key={g.v} type="button" aria-pressed={goal === g.v} onClick={() => { setGoal(g.v); setMethod(learning.methodForGoal(g.v, method, rec)); }}>{g.label}</button>)}</div></fieldset>}
          {m && <fieldset className="fo-coach-goal"><legend>Wie gut kennst du das schon?</legend>
            <div className="fo-coach-choices">{SELF.map(x => <button key={x.v} type="button" aria-pressed={before === x.v} onClick={() => setBefore(x.v)}>{x.label}</button>)}</div>
            <small className="fo-live-small">Nur für dich – das ist kein Test.</small></fieldset>}
          {(rec.alternatives.length > 0 || (rec.primary && method !== rec.primary)) && <ul className="fo-lc-alts">{[rec.primary, ...rec.alternatives].filter((x): x is MethodId => !!x && x !== method && recommendable(METHODS[x])).map(id => (
            <li key={id}><button type="button" className="fo-live-link" onClick={() => setMethod(id)}>{METHODS[id].title}<small>{` – ${METHODS[id].short}`}</small></button></li>))}</ul>}
        </details>
        <button type="button" className="fo-button fo-button--secondary" onClick={finishTask}><Check size={18} aria-hidden="true" />Schon erledigt</button>
      </div>
    );
  }

  const paused = journey.state === "paused";
  const cm = METHODS[journey.methodId as MethodId];
  if (focusOn && !paused) return (
    <div className="fo-live"><FocusMode title={task.title} action={cm?.steps[journey.index]?.action ?? null} minutes={Math.min(20, Math.max(10, cm?.minutes ?? 10))}
      onPause={() => { dispatch({ t: "pause" }); setFocusOn(false); }} onClose={() => setFocusOn(false)} /></div>);
  return (
    <div className="fo-live fo-lc">
      <LcBar back="/explore/schule" title={journey.special === "fractions" ? "Brüche verstehen" : cm?.title ?? "Lernweg"} count={finished(journey) ? null : `${journey.index + 1} / ${journey.steps.length}`} />
      {paused ? (
        <section className="fo-coach-card" aria-labelledby="coach-paused"><ArtField id="pause" /><h2 id="coach-paused">Pause</h2>
          <p>Dein Stand ist gespeichert. Trink etwas, beweg dich kurz.</p>
          <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={() => dispatch({ t: "resume" })}><Play size={18} aria-hidden="true" />Weiter</button>
          <button type="button" className="fo-button fo-button--secondary" onClick={finishTask}><Check size={18} aria-hidden="true" />Aufgabe erledigt</button>
        </section>
      ) : journey.special === "fractions" ? <FractionPath task={task} journey={journey} dispatch={dispatch} onFinish={finishTask} family={family} />
        : journey.special?.startsWith("moewenflug") ? <MoewenPath task={task} mode={journey.special === "moewenflug-lighthouse" ? "lighthouse" : "flashcards"} onFinish={finishTask} onFallback={() => { reset(); setMethod("flashcards"); }} />
        : journey.methodId === "five-step-reading" ? <ReadingPath task={task} journey={journey} dispatch={dispatch} onFinish={finishTask} family={family} />
        : <GenericPath task={task} journey={journey} dispatch={dispatch} onFinish={finishTask} family={family} onFocus={() => setFocusOn(true)} />}
      {!paused && !finished(journey) && !journey.special?.startsWith("moewenflug") && <section className="fo-lc-card" aria-labelledby="lc-today">
        <h2 id="lc-today">Dein Lernweg heute</h2>
        <PathList goals={journey.special === "fractions" ? FRACTION_GOALS : (cm?.steps.map(x => x.goal) ?? [])} minutes={cm?.minutes ?? 10} journey={journey} />
      </section>}
      {!paused && !finished(journey) && <Controls journey={journey} dispatch={dispatch} onFocus={() => setFocusOn(true)} onStop={() => { dispatch({ t: "cancel" }); clearJourney(task.id); reset(); }} />}
    </div>
  );
}

type Dispatch = (e: learning.JourneyAction) => void;
/** All steps done or skipped (the reducer keeps the index on the last step). */
const finished = (j: learning.Journey) => j.steps.every(s => s.state === "done" || s.state === "skipped");

function Controls({ journey, dispatch, onStop, onFocus }: { journey: learning.Journey; dispatch: Dispatch; onStop: () => void; onFocus: () => void }) {
  return (
    <nav className="fo-coach-controls" aria-label="Lernweg steuern">
      <button type="button" onClick={() => dispatch({ t: "back" })} disabled={journey.index === 0}><ArrowLeft size={18} aria-hidden="true" />Zurück</button>
      <button type="button" onClick={() => dispatch({ t: "skip" })}><SkipForward size={18} aria-hidden="true" />Über&shy;springen</button>
      <button type="button" onClick={onFocus}><Timer size={18} aria-hidden="true" />Fokus</button>
      <button type="button" onClick={() => dispatch({ t: "pause" })}><Pause size={18} aria-hidden="true" />Pause</button>
      <button type="button" onClick={onStop}><X size={18} aria-hidden="true" />Beenden</button>
    </nav>
  );
}

/** Segmented progress like the collage (Textdetektiv 1 / 5); the picture of the step sits below it. */
function Progress({ i, n }: { i: number; n: number; art?: CoachArtId | null }) {
  return <p className="fo-coach-progress" role="img" aria-label={`Schritt ${i + 1} von ${n}`}>{Array.from({ length: n }, (_, k) => <span key={k} data-on={k < i} data-now={k === i} aria-hidden="true" />)}</p>;
}

/** Header row of a Lerncoach screen: back arrow, centred title, optional step count (collage views 3, 6, 7). */
function LcBar({ back, title, count = null }: { back: string; title: string; count?: string | null }) {
  return <header className="fo-lc-bar"><Link href={back} className="fo-lc-back" aria-label="Zurück zu meinen Aufgaben"><ChevronLeft size={24} aria-hidden="true" /></Link>
    <span>{title}</span>{count ? <small aria-hidden="true">{count}</small> : <i aria-hidden="true" />}</header>;
}

const FRACTION_GOALS = ["Kleine Frage zum Start", "Eine Aufgabe selbst rechnen", "Eine ähnliche Aufgabe", "Wie sicher bist du?"];
const STEP_ICONS = [BookOpen, Lightbulb, Brain, RefreshCw, PenLine, Search];
const STEP_TONES = ["coral", "mango", "coral", "mango", "coral", "mango"];
const dueText = (d: string, today: string) => {
  const days = Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
  const wd = new Intl.DateTimeFormat("de-DE", { weekday: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  return days < 0 ? "Frist war schon" : days === 0 ? "Heute fällig" : days === 1 ? "Morgen fällig" : days < 7 ? `Fällig am ${wd}` : `Fällig am ${d.split("-").reverse().join(".")}`;
};

/** Dein Lernweg heute (collage view 4): one pastel row per step with icon, minutes and a tick box. */
function PathList({ goals, minutes, journey }: { goals: string[]; minutes: number; journey?: learning.Journey }) {
  const per = Math.max(1, Math.round(minutes / Math.max(1, goals.length)));
  return (
    <ol className="fo-lc-path">{goals.map((g, k) => {
      const Icon = STEP_ICONS[k % STEP_ICONS.length], st = journey?.steps[k]?.state;
      const state = st === "done" ? "erledigt" : st === "skipped" ? "übersprungen" : journey && k === journey.index ? "jetzt" : "offen";
      return (
        <li key={k} data-tone={STEP_TONES[k % STEP_TONES.length]} data-now={journey ? k === journey.index : undefined} aria-label={`${g}, etwa ${per} Minuten, ${state}`}>
          <Icon size={26} aria-hidden="true" /><span><strong>{g}</strong><small>{per} Minuten</small></span>
          <i className="fo-lc-tick" data-on={st === "done"} aria-hidden="true">{st === "done" ? <Check size={16} /> : null}</i>
        </li>);
    })}</ol>
  );
}

/** Help ladder: prepared help first (always works), the AI only when online; then explicit parent help. */
function HelpLadder({ prepared, ask, task, family, journey, dispatch }: { prepared: string[]; ask?: (level: 0 | 1 | 2) => Promise<string | null>; task: Task; family: LiveFamily; journey: learning.Journey; dispatch: Dispatch }) {
  const [shown, setShown] = useState<string[]>([]), [busy, setBusy] = useState(false), [asked, setAsked] = useState(journey.askedParent);
  const level = Math.min(journey.helpLevel, 2) as 0 | 1 | 2;
  const more = async () => {
    setBusy(true);
    const ai = ask ? await ask(level) : null;
    setShown(s => [...s, ai ?? prepared[Math.min(level, prepared.length - 1)]]);
    dispatch({ t: "help" }); setBusy(false);
  };
  const adults = family.members.filter(m => m.role !== "child");
  const askParent = () => {
    const to = adults[0]; if (!to) return;
    void addTaskByChild(to.personId, `Hilfe bei: ${task.title}`.slice(0, 200), berlinDate(new Date())).then(r => {
      if (r.ok) { void notifyRequest(r.id); dispatch({ t: "ask-parent" }); setAsked(true); announceChange(); }
    });
  };
  return (
    <div className="fo-coach-help">
      {shown.map((h, k) => <p key={k} className="fo-coach-hint" role="status"><Lightbulb size={18} aria-hidden="true" />{h}</p>)}
      <div className="fo-coach-helprow"><Art id="help" size="thumb" />
        {journey.helpLevel < 3
          ? <span><small>Hängst du fest?</small><button type="button" className="fo-live-link" disabled={busy} aria-busy={busy} onClick={() => void more()}><Lightbulb size={16} aria-hidden="true" />{shown.length ? "Noch ein Tipp" : "Tipp bitte"}</button></span>
          : asked ? <span>{adults[0]?.name ?? "Mama oder Papa"} weiß Bescheid und hilft dir.</span>
          : adults.length > 0 ? <span><small>Die Tipps reichen nicht?</small><button type="button" className="fo-live-link" onClick={askParent}><HandHelping size={16} aria-hidden="true" />{adults[0].name} um Hilfe bitten</button></span>
          : <span>Frag morgen in der Schule nach – das ist völlig in Ordnung.</span>}
      </div>
    </div>
  );
}

/* ── A: Brüche addieren ─────────────────────────────────────────────────────────────────────────── */
function FractionPath({ task, journey, dispatch, onFinish, family }: { task: Task; journey: learning.Journey; dispatch: Dispatch; onFinish: () => void; family: LiveFamily }) {
  const seed = useMemo(() => [...task.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), [task.id]);
  const fromTask = learning.parseSum(`${task.title} ${task.details ?? ""}`.match(/\d+\s*\/\s*\d+\s*\+\s*\d+\s*\/\s*\d+/)?.[0] ?? "");
  const sums = useMemo(() => [fromTask ?? learning.similarSum(seed), learning.similarSum(seed + 1), learning.similarSum(seed + 2)], [fromTask, seed]);
  const [round, setRound] = useState(0), [answer, setAnswer] = useState(""), [verdict, setVerdict] = useState<learning.FractionVerdict | null>(null);
  const [warm, setWarm] = useState<string | null>(null);
  const step = finished(journey) ? "self" : journey.steps[journey.index]?.id;
  const sum = sums[Math.min(round, sums.length - 1)];
  const check = () => {
    const v = learning.checkSum(sum, answer); setVerdict(v);
    if (v.kind !== "unreadable") dispatch({ t: "checked", correct: v.kind === "correct" });
  };
  const nextSimilar = () => { setRound(r => r + 1); setAnswer(""); setVerdict(null); };
  return (
    <section className="fo-coach-card" aria-labelledby="fr-h">
      <Progress i={journey.index} n={journey.steps.length} />
      {step === "warmup" && <ArtField id="worked-example" />}
      {step === "warmup" && <>
        <h2 id="fr-h">Kleine Frage zum Start</h2>
        <p>Eine Pizza ist in 2 Stücke geschnitten, eine gleich große in 3 Stücke. Welches Stück ist größer?</p>
        <div className="fo-coach-choices" role="group" aria-label="Antwort wählen">
          {[["1/2", "Ein Halbes"], ["1/3", "Ein Drittel"], ["gleich", "Gleich groß"]].map(([v, l]) => (
            <button key={v} type="button" aria-pressed={warm === v} onClick={() => setWarm(v)}>{l}</button>))}
        </div>
        {warm && <p className="fo-coach-hint" role="status">{warm === "1/2" ? "Genau: Halbe sind größer als Drittel. Deshalb kann man sie nicht einfach zusammenzählen." : "Schau noch mal: Je mehr Stücke, desto kleiner ist jedes Stück. Halbe sind größer."}</p>}
        <button type="button" className="fo-button fo-button--primary fo-coach-main" disabled={warm !== "1/2"} onClick={() => dispatch({ t: "next" })}>Weiter</button>
      </>}
      {(step === "try" || step === "similar") && <>
        <h2 id="fr-h">{step === "try" ? "Jetzt du" : "Eine ähnliche Aufgabe"}</h2>
        <p className="fo-coach-task" aria-label={`${learning.show(sum.a)} plus ${learning.show(sum.b)}`}>{learning.show(sum.a)} + {learning.show(sum.b)} = ?</p>
        <p className="fo-live-small">Rechne auf Papier oder im Kopf und tippe das Ergebnis ein, z. B. 5/6.</p>
        <label className="fo-sr-only" htmlFor="fr-in">Dein Ergebnis</label>
        <input id="fr-in" className="fo-coach-input" inputMode="text" autoComplete="off" value={answer} onChange={e => { setAnswer(e.target.value); setVerdict(null); }} placeholder="z. B. 5/6" />
        {!verdict || verdict.kind !== "correct"
          ? <button type="button" className="fo-button fo-button--primary fo-coach-main" disabled={!answer.trim()} onClick={check}>Prüfen</button>
          : <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={() => { if (step === "try") nextSimilar(); dispatch({ t: "next" }); }}>Weiter</button>}
        {verdict && <p className={`fo-coach-hint${verdict.kind === "correct" ? " fo-coach-hint--ok" : ""}`} role="status">{
          verdict.kind === "correct" ? (verdict.simplified ? "Richtig! Du hast einen gemeinsamen Nenner gefunden." : `Richtig! Gekürzt wäre es ${learning.show(learning.add(sum))}.`)
          : verdict.kind === "added-both" ? "Du hast Zähler und Nenner zusammengezählt. Aber die Stücke sind verschieden groß – schau, ob du sie zuerst gleich groß machen kannst."
          : verdict.kind === "common-denominator" ? "Der Nenner stimmt schon! Prüfe noch einmal, wie viele Stücke du jeweils hast."
          : verdict.kind === "unreadable" ? "Schreib das Ergebnis als Bruch, z. B. 5/6." : "Noch nicht. Fehler sind Helfer – probier es mit einem Tipp."}</p>}
        {verdict?.kind === "correct" && step === "try" && journey.helpLevel === 0 && <p className="fo-live-small">Du kennst den Weg schon – weiter geht es gleich mit einer ähnlichen Aufgabe.</p>}
        <HelpLadder prepared={learning.fractionHints(sum)} task={task} family={family} journey={journey} dispatch={dispatch}
          ask={level => askCoach({ action: "help", subject: "Mathe", step: `${learning.show(sum.a)} + ${learning.show(sum.b)}`, attempt: answer || null, level }).then(a => a?.action === "help" ? a.text : null)} />
      </>}
      {step === "self" && <Finish journey={journey} dispatch={dispatch} topic="Brüche addieren" onFinish={onFinish} task={task} />}
    </section>
  );
}

/* ── B: Sachtext – Textdetektiv ─────────────────────────────────────────────────────────────────── */
function ReadingPath({ task, journey, dispatch, onFinish, family }: { task: Task; journey: learning.Journey; dispatch: Dispatch; onFinish: () => void; family: LiveFamily }) {
  const [question, setQuestion] = useState(""), [passage, setPassage] = useState(task.details ?? ""), [explain, setExplain] = useState("");
  const [askMsg, setAskMsg] = useState<string | null>(null);
  const step = finished(journey) ? undefined : journey.steps[journey.index]?.id;
  const status = learning.materialStatus(passage), fit = question && passage ? learning.passageFit(question, passage) : 0;
  const copied = explain && passage ? learning.copiedShare(explain, passage) : 0;
  const next = () => dispatch({ t: "next" });
  const m = METHODS["five-step-reading"];
  const cur = m.steps.find(s => s.id === step);
  return (
    <section className="fo-coach-card" aria-labelledby="rd-h">
      <Progress i={journey.index} n={journey.steps.length} />
      {step && <ArtField id="reading" />}
      <h2 id="rd-h" className="fo-lc-title">{cur?.goal ?? "Fertig"}</h2>
      {step === "overview" && <><p className="fo-lc-lead">{cur!.action}</p>
        <label htmlFor="rd-p">Der Text oder ein Abschnitt (abtippen oder einfügen)</label>
        <textarea id="rd-p" className="fo-coach-text" rows={5} value={passage} onChange={e => setPassage(e.target.value)} placeholder="Du kannst auch auf Papier arbeiten und das hier leer lassen." />
        {status !== "ok" && <p className="fo-live-small">{status === "missing" ? "Ohne Text kann ich dir beim Lesen nicht helfen – auf Papier geht es trotzdem." : "Etwas mehr Text wäre gut: zwei, drei Sätze reichen."}</p>}
        <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={async () => {
          if (status !== "missing") { const a = await askCoach({ action: "understand", subject: task.subject, task: task.title, excerpt: passage, methods: ["five-step-reading"] }); if (a?.action === "understand") setAskMsg(a.question ?? a.firstStep); }
          next();
        }}>Weiter</button></>}
      {step === "questions" && <><p className="fo-lc-lead">{cur!.action}</p>
        {askMsg && <p className="fo-coach-hint"><Lightbulb size={18} aria-hidden="true" />{askMsg}</p>}
        <label htmlFor="rd-q">Deine Frage an den Text</label>
        <input id="rd-q" className="fo-coach-input" value={question} onChange={e => setQuestion(e.target.value)} placeholder="z. B. Wie entstehen Vulkane?" />
        <div className="fo-coach-choices">{["Worum geht es?", "Warum ist das so?", "Was passiert danach?"].map(q => <button key={q} type="button" onClick={() => setQuestion(q)}>{q}</button>)}</div>
        <button type="button" className="fo-button fo-button--primary fo-coach-main" disabled={!question.trim()} onClick={next}>Weiter</button></>}
      {step === "read" && <><p className="fo-lc-lead">{cur!.action}</p>
        {passage && <p className="fo-live-small">{fit >= 0.5 ? "Dein Abschnitt passt zu deiner Frage." : "In deinem Abschnitt finde ich die Wörter aus deiner Frage kaum. Ist es die richtige Stelle?"}</p>}
        <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={next}>Stelle gefunden</button>
        <HelpLadder prepared={learning.READING_HINTS} task={task} family={family} journey={journey} dispatch={dispatch}
          ask={status === "ok" ? level => askCoach({ action: "help", subject: task.subject, step: `Frage: ${question}`, excerpt: passage, level }).then(a => a?.action === "help" ? a.text : null) : undefined} /></>}
      {step === "explain" && <><p className="fo-lc-lead">{cur!.action} Der Text ist jetzt ausgeblendet.</p>
        <label htmlFor="rd-e">Deine Erklärung (oder laut sagen und abhaken)</label>
        <textarea id="rd-e" className="fo-coach-text" rows={4} value={explain} onChange={e => setExplain(e.target.value)} />
        {copied > 0.6 && <p className="fo-live-small">Das klingt fast wie der Text. Versuch es mit deinen eigenen Worten.</p>}
        <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={next}>Erklärt</button></>}
      {step === "check" && <><p className="fo-lc-lead">{cur!.action}</p>
        {passage && <blockquote className="fo-coach-passage">{passage}</blockquote>}
        <div className="fo-coach-choices" role="group" aria-label="Hat deine Erklärung gepasst?">
          <button type="button" onClick={() => { dispatch({ t: "checked", correct: true }); next(); }}>Passt</button>
          <button type="button" onClick={() => { dispatch({ t: "checked", correct: false }); next(); }}>Fehlte noch was</button></div></>}
      {!step && <Finish journey={journey} dispatch={dispatch} topic={task.title} onFinish={onFinish} task={task} />}
    </section>
  );
}

/* ── C: Englisch – Möwenflug ────────────────────────────────────────────────────────────────────── */
function MoewenPath({ task, mode, onFinish, onFallback }: { task: Task; mode: learning.MoewenMode; onFinish: () => void; onFallback: () => void }) {
  const lesson = learning.lessonFor(`${task.title} ${task.details ?? ""}`);
  const link = MOEWEN_ENABLED ? learning.buildMoewenLink(MOEWEN_URL, mode, lesson, `/explore/schule?aufgabe=${task.id}`) : null;
  return (
    <section className="fo-coach-card" aria-labelledby="mw-h">
      <ArtField id={mode === "lighthouse" ? "test-prep" : "flashcards"} />
      <h2 id="mw-h">{mode === "lighthouse" ? "Testvorbereitung im Leuchtturm" : "Karteikarten in Möwenflug"}</h2>
      {link ? <>
        <p>{mode === "lighthouse" ? "Möwenflug öffnet die Leuchtturm-Testvorbereitung." : lesson ? `Möwenflug öffnet die Karteikarten zu „${learning.MOEWEN_LESSONS[lesson]}“.` : "Möwenflug öffnet die Auswahl der Karteikarten."} Danach kommst du hierher zurück.</p>
        <a className="fo-button fo-button--primary fo-coach-main" href={link}>In Möwenflug üben</a>
        <p className="fo-live-small">Deine Aufgabe bleibt offen, bis du sie hier selbst abhakst.</p>
      </> : <>
        <p>Die Verbindung zu Möwenflug ist noch nicht eingeschaltet. Du kannst hier mit Karteikarten üben.</p>
        <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={onFallback}>Hier mit Karteikarten üben</button>
      </>}
      <button type="button" className="fo-button fo-button--secondary" onClick={onFinish}><Check size={18} aria-hidden="true" />Aufgabe erledigt</button>
    </section>
  );
}

/* ── Every released method: one card per step ───────────────────────────────────────────────────── */
function GenericPath({ task, journey, dispatch, onFinish, family, onFocus }: { task: Task; journey: learning.Journey; dispatch: Dispatch; onFinish: () => void; family: LiveFamily; onFocus: () => void }) {
  const m = METHODS[journey.methodId as MethodId];
  const step = m?.steps[journey.index];
  if (!m || !step || finished(journey))
    return <section className="fo-coach-card"><Finish journey={journey} dispatch={dispatch} topic={task.title} onFinish={onFinish} task={task} /></section>;
  const last = journey.index === m.steps.length - 1;
  const special: CoachArtId | null = m.id === "keyword" && step.id === "picture" ? "keyword"
    : m.id === "mindmap" && step.id === "center" && taskArt(task) === "school-project" ? "school-project"
    : m.id === "project-plan" && step.id === "result" ? "project-plan" : m.id === "focus-anchor" && step.id === "focus" ? "focus"
    : (m.id === "body-list" && step.id === "stations") || (m.id === "chain" && step.id === "story") ? (m.id as CoachArtId) : null;
  const hero = m.id === "loci" || (m.id === "keyword" && step.id !== "picture") || (m.id === "mindmap" && ["words", "links", "explain"].includes(step.id)) ? null : special ?? methodArt(m.id, null);
  return (
    <section className="fo-coach-card" aria-labelledby="gp-h">
      <Progress i={journey.index} n={m.steps.length} />
      {hero && <ArtField id={hero} />}
      <h2 id="gp-h" className="fo-lc-title">{m.id === "keyword" ? "Deine Eselsbrücke" : m.id === "loci" ? "Dein Gedächtnispalast" : step!.goal}</h2>
      <p className="fo-coach-action fo-lc-lead">{step!.action}</p>
      {m.id === "keyword" && <KeywordTool taskId={task.id} step={step.id} dispatch={dispatch} />}
      {m.id === "mindmap" && <MindmapTool task={task} step={step.id} dispatch={dispatch} />}
      {m.id === "project-plan" && <ProjectStep task={task} step={step.id} />}
      {(m.id === "loci" || m.id === "body-list" || m.id === "chain") && <StationsTool taskId={task.id} method={m.id} step={step.id} dispatch={dispatch} />}
      {m.id === "focus-anchor" && step.id === "focus" && <button type="button" className="fo-button fo-button--secondary" onClick={onFocus}><Timer size={18} aria-hidden="true" />Fokuszeit starten</button>}
      <p className="fo-live-small">Fertig, wenn: {step!.done}</p>
      <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={() => dispatch({ t: "next" })}>{last ? "Geschafft" : "Erledigt, weiter"}</button>
      <HelpLadder prepared={[`Mach den Schritt kleiner: nur den ersten Satz oder das erste Wort.`, `Schau in dein Heft oder Buch, wie es dort steht.`, `Mach eine kurze Pause und versuch es dann noch einmal.`]} task={task} family={family} journey={journey} dispatch={dispatch}
        ask={level => askCoach({ action: "help", subject: task.subject, step: `${m.title}: ${step!.action}`, level }).then(a => a?.action === "help" ? a.text : null)} />
    </section>
  );
}

/** End: self-check (kept apart from checked results), optional review proposal only after confirmation, explicit completion. */
function Finish({ journey, dispatch, topic, onFinish, task }: { journey: learning.Journey; dispatch: Dispatch; topic: string; onFinish: () => void; task: Task }) {
  const today = berlinDate(new Date());
  const [review, setReview] = useState<"open" | "taken" | "declined">("open");
  const result: learning.ReviewResult = journey.checked.total === 0 ? (journey.selfAfter === "sure" ? "right" : "unsure")
    : journey.checked.correct === journey.checked.total ? "right" : journey.checked.correct === 0 ? "wrong" : "unsure";
  const proposal = learning.proposeReview({ childId: "me", topic, today, result, round: 0, testDay: null });
  const accept = () => { if (!proposal) return; void addTaskByChild(task.childId, `Wiederholen: ${topic}`.slice(0, 200), proposal.day).then(r => { if (r.ok) { setReview("taken"); announceChange(); } }); };
  return (
    <div className="fo-coach-finish">
      <Art id="achievement-effort" size="card" />
      <h2>Geschafft!</h2>
      {journey.checked.total > 0 && <p>Geprüft: {journey.checked.correct} von {journey.checked.total} richtig.</p>}
      <fieldset className="fo-coach-choices"><legend>Wie sicher fühlst du dich jetzt?</legend>
        {SELF.map(s => <button key={s.v} type="button" aria-pressed={journey.selfAfter === s.v} onClick={() => dispatch({ t: "self", when: "after", value: s.v })}>{s.label}</button>)}
      </fieldset>
      {proposal && review === "open" && <div className="fo-coach-review"><Art id="spaced-review" size="thumb" /><p>{proposal.reason} Vorschlag: {new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(`${proposal.day}T12:00:00Z`))}, 5 Minuten.</p>
        <div className="fo-coach-choices"><button type="button" onClick={accept}>Ja, eintragen</button><button type="button" onClick={() => setReview("declined")}>Nein danke</button></div></div>}
      {review === "taken" && <p className="fo-live-small" role="status">Wiederholung ist eingetragen.</p>}
      <NextHelp journey={journey} task={task} />
      <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={onFinish}><Check size={18} aria-hidden="true" />Aufgabe erledigt</button>
      <button type="button" className="fo-button fo-button--secondary" onClick={() => dispatch({ t: "pause" })}>Später weitermachen</button>
    </div>
  );
}

/** KI 1 – understand: goal and a first step from the task. Without AI: the method's own first step. */
function StartHelp({ task, method }: { task: Task; method: learning.LearningMethod }) {
  const [state, setState] = useState<"idle" | "busy" | { goal: string | null; first: string | null; question: string | null; ai: boolean }>("idle");
  const ask = async () => {
    setState("busy");
    const a = await askCoach({ action: "understand", subject: task.subject, task: task.title, excerpt: task.details?.slice(0, 600) ?? null, methods: [method.id] });
    setState(a?.action === "understand" ? { goal: a.goal, first: a.firstStep, question: a.question, ai: true }
      : { goal: null, first: method.steps[0] ? `${method.steps[0].goal}: ${method.steps[0].action}` : null, question: null, ai: false });
  };
  if (state === "idle") return <button type="button" className="fo-live-link" onClick={() => void ask()}><Lightbulb size={16} aria-hidden="true" />Wie fange ich an?</button>;
  if (state === "busy") return <p className="fo-live-small" role="status">Ich schaue mir deine Aufgabe an …</p>;
  return (
    <div className="fo-coach-hint" role="status"><Lightbulb size={18} aria-hidden="true" /><span>
      {state.question ? <>Eine Frage vorab: {state.question}</> : <>{state.goal && <>Ziel: {state.goal} </>}{state.first && <>Erster Schritt: {state.first}</>}</>}
      {!state.ai && <small className="fo-coach-hint__note"> (vorbereiteter Tipp)</small>}</span></div>
  );
}

/** KI 3 – next: put the stored progress into words and pick one of the offered next steps. Without AI: the first offer. */
function NextHelp({ journey, task }: { journey: learning.Journey; task: Task }) {
  const rec = useMemo(() => coachFor(task, berlinDate(new Date())), [task]);
  const offered = [...new Set([...rec.alternatives, rec.primary].filter((x): x is MethodId => !!x && x !== journey.methodId && recommendable(METHODS[x])))].slice(0, 3);
  const [out, setOut] = useState<null | "busy" | { observed: string | null; pick: MethodId }>(null);
  if (!offered.length) return null;
  const ask = async () => {
    setOut("busy");
    const done = journey.steps.filter(s => s.state === "done").length;
    const a = await askCoach({ action: "next", subject: task.subject, topic: task.title, offered: offered.map(id => METHODS[id].title),
      progress: { stepsDone: done, stepsTotal: journey.steps.length, correct: journey.checked.correct, checked: journey.checked.total } });
    setOut(a?.action === "next" && offered[a.suggestion] ? { observed: a.observed, pick: offered[a.suggestion] } : { observed: null, pick: offered[0] });
  };
  if (!out) return <button type="button" className="fo-live-link" onClick={() => void ask()}><Lightbulb size={16} aria-hidden="true" />Was übe ich als Nächstes?</button>;
  if (out === "busy") return <p className="fo-live-small" role="status">Einen Moment …</p>;
  return <p className="fo-coach-hint" role="status"><Lightbulb size={18} aria-hidden="true" /><span>{out.observed ? `${out.observed} ` : ""}Nächstes Mal: <strong>{METHODS[out.pick].title}</strong> – {METHODS[out.pick].short}</span></p>;
}

/* ── Fokus: full screen, topic, timer, pause / continue / end, active break; no sound (SPEC) ──────── */
const FOCUS_KEY = "familyos.focus.v1";
interface FocusState { phase: "choose" | "run" | "hold" | "break" | "over"; endsAt: number | null; left: number; title: string }
function loadFocus(title: string): FocusState {
  try { const f = JSON.parse(localStorage.getItem(FOCUS_KEY) ?? "null") as FocusState | null; if (f && f.title === title) return f; } catch { /* none */ }
  return { phase: "choose", endsAt: null, left: 0, title };
}
/** Wall-clock time from now (called from event handlers only). */
const fromNow = (ms: number) => Date.now() + ms;
const mmss = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export function FocusMode({ title, action, minutes, onPause, onClose, closeHref }: { title: string; action: string | null; minutes: number; onPause?: () => void; onClose?: () => void; closeHref?: string }) {
  const [f, setF] = useState<FocusState>(() => (typeof localStorage === "undefined" ? { phase: "choose", endsAt: null, left: 0, title } : loadFocus(title)));
  const [now, setNow] = useState(() => Date.now());
  const put = (n: FocusState) => { setF(n); try { localStorage.setItem(FOCUS_KEY, JSON.stringify(n)); } catch { /* memory only */ } };
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = f.endsAt ? f.endsAt - now : f.left;
  const ended = (f.phase === "run" || f.phase === "break") && left <= 0;
  const start = (min: number) => put({ phase: "run", endsAt: fromNow(min * 60_000), left: 0, title });
  const end = () => { try { localStorage.removeItem(FOCUS_KEY); } catch { /* ignore */ } onClose?.(); };
  const isBreak = f.phase === "break" || (f.phase === "run" && ended);
  return (
    <section className="fo-coach-focus" aria-labelledby="focus-h">
      <Art id={isBreak ? "pause" : "focus"} size="hero" eager />
      <p className="fo-eyebrow">{isBreak ? "Aktive Pause" : "Fokuszeit"}</p>
      <h1 id="focus-h">{title}</h1>
      {f.phase === "choose" ? <>
        {action && <p className="fo-coach-action">{action}</p>}
        <p>Handy weg, alles andere zu. Wie lange willst du dich konzentrieren?</p>
        <div className="fo-coach-choices" role="group" aria-label="Wie lange?">
          {[5, 10, 15, 20].map(m => <button key={m} type="button" aria-pressed={m === minutes} onClick={() => start(m)}>{m} Min.</button>)}
        </div>
      </> : f.phase === "break" ? <>
        <p className="fo-coach-focus__time" role="timer" aria-live="off">{ended ? "0:00" : mmss(left)}</p>
        <p>{ended ? "Pause vorbei. Bereit für die nächste Runde?" : "Steh auf, trink ein Glas Wasser, schau aus dem Fenster."}</p>
        <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={() => put({ phase: "choose", endsAt: null, left: 0, title })}><Play size={18} aria-hidden="true" />Weiter lernen</button>
      </> : ended ? <>
        <p className="fo-coach-focus__time">0:00</p>
        <p role="status">Geschafft! Jetzt eine kurze, aktive Pause.</p>
        <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={() => put({ phase: "break", endsAt: fromNow(3 * 60_000), left: 0, title })}>3 Minuten Pause</button>
      </> : <>
        {action && <p className="fo-coach-action">{action}</p>}
        <p className="fo-coach-focus__time" role="timer" aria-live="off" aria-label={`Noch ${mmss(left)} Minuten`}>{mmss(left)}</p>
        {f.phase === "hold"
          ? <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={() => put({ phase: "run", endsAt: fromNow(f.left), left: 0, title })}><Play size={18} aria-hidden="true" />Weiter</button>
          : <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={() => put({ phase: "hold", endsAt: null, left, title })}><Pause size={18} aria-hidden="true" />Anhalten</button>}
        <button type="button" className="fo-button fo-button--secondary" onClick={() => put({ phase: "break", endsAt: fromNow(3 * 60_000), left: 0, title })}>Aktive Pause</button>
      </>}
      {onPause && <button type="button" className="fo-live-link" onClick={() => { end(); onPause(); }}>Später weitermachen (Stand wird gespeichert)</button>}
      {closeHref ? <Link className="fo-live-link" href={closeHref} onClick={() => { try { localStorage.removeItem(FOCUS_KEY); } catch { /* ignore */ } }}>Fokus beenden</Link>
        : <button type="button" className="fo-live-link" onClick={end}>Fokus beenden</button>}
    </section>
  );
}

/* ── Eselsbrücke (view 5): word, meaning, own memory hook; private on this device ───────────────── */
function useLocal<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => { try { return (JSON.parse(localStorage.getItem(key) ?? "null") as T | null) ?? init; } catch { return init; } });
  return [v, (n: T) => { setV(n); try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* memory only */ } }];
}
function KeywordTool({ taskId, step, dispatch }: { taskId: string; step: string; dispatch: Dispatch }) {
  const [b, setB] = useLocal(`familyos.bridge.v1.${taskId}`, { word: "", meaning: "", hook: "" });
  const [shown, setShown] = useState(false);
  const hook = <label className="fo-lc-hook"><PenLine size={20} aria-hidden="true" /><span className="fo-sr-only">Meine Merkhilfe</span>
    <textarea rows={2} value={b.hook} onChange={e => setB({ ...b, hook: e.target.value.slice(0, 200) })} placeholder="Meine Merkhilfe …" /></label>;
  if (step === "hear") return <div className="fo-coach-fields">
    <ArtField id="keyword" />
    <label>Das schwierige Wort<input className="fo-coach-input" value={b.word} onChange={e => setB({ ...b, word: e.target.value.slice(0, 60) })} placeholder="z. B. sheep" /></label>
    <label>Was es bedeutet<input className="fo-coach-input" value={b.meaning} onChange={e => setB({ ...b, meaning: e.target.value.slice(0, 60) })} placeholder="z. B. Schaf" /></label></div>;
  if (step === "bridge" || step === "picture") return <div className="fo-coach-fields">
    {step === "bridge" && <ArtField id="keyword" />}
    {b.word && <p className="fo-coach-pair">{b.word} = {b.meaning || "…"}</p>}
    {hook}<small className="fo-live-small">Bleibt nur auf diesem Gerät.</small></div>;
  if (step === "recall" && b.word) return <div className="fo-coach-fields">
    <ArtField id="keyword" />
    <p className="fo-coach-pair">{b.word} = {shown ? b.meaning : "?"}</p>
    {!shown ? <button type="button" className="fo-button fo-button--secondary" onClick={() => setShown(true)}>Ich hab’s – zeigen</button>
      : <div className="fo-coach-choices" role="group" aria-label="Wusstest du es?"><button type="button" onClick={() => dispatch({ t: "checked", correct: true })}>Gewusst</button><button type="button" onClick={() => dispatch({ t: "checked", correct: false })}>Noch nicht</button></div>}
    {b.hook && shown && <p className="fo-live-small">Deine Merkhilfe: {b.hook}</p>}</div>;
  return <ArtField id="keyword" />;
}

/* ── Mindmap (view 8): centre, up to four branches with key words; private on this device ───────── */
function MindmapTool({ task, step, dispatch }: { task: Task; step: string; dispatch: Dispatch }) {
  const [mm, setMm] = useLocal(`familyos.mindmap.v1.${task.id}`, { center: task.title.slice(0, 40), branches: ["", "", "", ""], words: ["", "", "", ""] });
  const [hidden, setHidden] = useState(step === "explain");
  const setAt = (k: "branches" | "words", i: number, v: string) => setMm({ ...mm, [k]: mm[k].map((x, j) => j === i ? v.slice(0, 40) : x) });
  const map = <figure className="fo-mindmap" aria-label={`Mindmap ${mm.center}: ${mm.branches.filter(Boolean).join(", ")}`}>
    <svg className="fo-mindmap__lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {[["M50,50 C38,46 30,36 26,24", "mango"], ["M50,50 C62,46 70,36 74,24", "sky"], ["M50,50 C38,54 30,64 26,76", "mint"], ["M50,50 C62,54 70,64 74,76", "coral"]]
        .map(([d, tone], i) => mm.branches[i] ? <path key={i} d={d} data-tone={tone} /> : null)}</svg>
    {mm.branches.map((br, i) => <div key={i} className={`fo-mindmap__b fo-mindmap__b--${i}`} hidden={!br}><strong>{br}</strong>{mm.words[i] && <small>{mm.words[i]}</small>}</div>)}
    <div className="fo-mindmap__c">{mm.center || "Thema"}</div></figure>;
  if (step === "center") return <label className="fo-coach-fields">Dein Thema in der Mitte<input className="fo-coach-input" value={mm.center} onChange={e => setMm({ ...mm, center: e.target.value.slice(0, 40) })} /></label>;
  if (step === "branches") return <div className="fo-coach-fields">{mm.branches.map((v, i) => <label key={i}>Ast {i + 1}<input className="fo-coach-input" value={v} onChange={e => setAt("branches", i, e.target.value)} placeholder={["z. B. Entstehung", "z. B. Arten", "z. B. Ausbrüche", "z. B. Beispiele"][i]} /></label>)}</div>;
  if (step === "words") return <div className="fo-coach-fields">{mm.branches.map((br, i) => br && <label key={i}>Stichwörter zu „{br}“<input className="fo-coach-input" value={mm.words[i]} onChange={e => setAt("words", i, e.target.value)} /></label>)}{map}</div>;
  if (step === "links") return map;
  if (step === "explain") return <div className="fo-coach-fields">
    {hidden ? <button type="button" className="fo-button fo-button--secondary" onClick={() => setHidden(false)}>Erklärt – Mindmap zeigen</button>
      : <>{map}<div className="fo-coach-choices" role="group" aria-label="Hast du alle Äste erklärt?"><button type="button" onClick={() => dispatch({ t: "checked", correct: true })}>Alle Äste erklärt</button><button type="button" onClick={() => dispatch({ t: "checked", correct: false })}>Einer fehlte</button></div></>}</div>;
  return null;
}

/* ── Projekt: the existing planner (/explore/projekt) makes the stages; the coach leads there ────── */
function ProjectStep({ task, step }: { task: Task; step: string }) {
  if (step === "steps" || step === "approve") return <Link className="fo-button fo-button--secondary" href="/explore/projekt">Etappen im Projektplaner {step === "approve" ? "ansehen" : "planen"}</Link>;
  if (step === "buffer" && task.dueOn) {
    const { plan } = learning.planProjectBackwards(["Start", "Mitte", "Fertig"], berlinDate(new Date()), task.dueOn);
    return <p className="fo-live-small">Abgabe {task.dueOn.split("-").reverse().join(".")}: Plane den letzten Schritt spätestens für den {plan[plan.length - 1].day.split("-").reverse().join(".")}. Der Tag davor bleibt frei.</p>;
  }
  return null;
}

/** Lernen without a task (collage views 1, 2, 9): title card, six pastel tiles, tasks, Methodenkoffer with stairs. */
function Library({ tasks }: { tasks: Task[]; all?: Task[] }) {
  const records = useLearningRecords();
  const running = tasks.filter(t => typeof localStorage !== "undefined" && localStorage.getItem(`familyos.journey.v1.${t.id}`));
  const own = tasks.filter(t => !t.seriesId || t.kind === "school").slice(0, 12);
  const released = Object.values(METHODS).filter(m => m.status === "released")
    .map(m => ({ m, st: learning.methodStage(records, m.id) })).sort((a, b) => b.st.stage - a.st.stage);
  const later = Object.values(METHODS).filter(m => m.status !== "released");
  return (
    <div className="fo-live fo-lc">
      <header className="fo-lc-splash">
        <p className="fo-lc-brand">familyOS</p>
        <p className="fo-lc-pill">Lerncoach</p>
        <p className="fo-lc-claim">Lernen, planen, wachsen – gemeinsam.</p>
        <Art id="learning-world" size="hero" eager />
      </header>
      <section aria-labelledby="lib-coach">
        <h2 id="lib-coach" className="fo-lc-h">Dein Lerncoach</h2>
        <nav className="fo-lc-tiles" aria-label="Lerncoach">
          <a href="#lib-tasks" data-tone="lavender"><Art id="homework" size="card" eager /><span>Meine Aufgaben</span></a>
          <a href="#lib-m" data-tone="mango"><Art id="methods" size="card" eager /><span>Lernmethoden</span></a>
          <Link href="/explore/lernen?fokus=1" data-tone="coral"><Art id="focus" size="card" eager /><span>Fokus &amp; Konzentration</span></Link>
          <Link href="/explore#kid-rewards" data-tone="mint"><Heart size={64} aria-hidden="true" className="fo-lc-tile-icon" /><span>Motivation</span></Link>
          <Link href="/explore/erfolge" data-tone="sky"><Art id="competence" size="card" eager /><span>Mein Fortschritt</span></Link>
          <Link href="/explore/profil" data-tone="peach"><Users size={64} aria-hidden="true" className="fo-lc-tile-icon" /><span>Familie</span></Link>
        </nav>
      </section>
      {running.length > 0 && <section className="fo-lc-card" aria-labelledby="lib-run"><h2 id="lib-run">Weitermachen</h2>
        <ul className="fo-lc-rows">{running.map(t => <li key={t.id} data-tone={artTone(taskArt(t))}><Link href={`/explore/lernen?aufgabe=${t.id}`}><Art id={taskArt(t)} size="thumb" /><span>{t.title}</span></Link></li>)}</ul></section>}
      <section className="fo-lc-card" aria-labelledby="lib-tasks-h" id="lib-tasks"><h2 id="lib-tasks-h">Meine Aufgaben</h2>
        {own.length ? <ul className="fo-lc-rows">{own.map(t => <li key={t.id} data-tone={artTone(taskArt(t))}><Link href={`/explore/lernen?aufgabe=${t.id}`}><Art id={taskArt(t)} size="thumb" /><span>{t.title}</span></Link></li>)}</ul>
          : <p className="fo-live-small">Gerade keine offenen Aufgaben. Gut gemacht!</p>}</section>
      <section className="fo-lc-card" aria-labelledby="lib-m-h" id="lib-m"><h2 id="lib-m-h">Dein Methodenkoffer</h2>
        <ul className="fo-lc-skills" aria-label="Fünf Fähigkeiten">{SKILLS.map(sk => <li key={sk.id} data-tone={artTone(sk.id)}><Art id={sk.id} size="thumb" /><span>{sk.title}</span></li>)}</ul>
        <ul className="fo-lc-kit">{released.map(({ m, st }) => (
          <li key={m.id}><span className="fo-lc-kit__icon" data-tone={artTone(methodArt(m.id, null))}><Art id={methodArt(m.id, null)} size="thumb" /></span>
            <span className="fo-lc-kit__text"><strong>{m.title}</strong>
              <small>{st.stage === 0 ? m.short : `${learning.STAGES[st.stage - 1].label}${st.completed ? ` · ${st.completed}× geschafft` : ""}`}</small>
              <span className="fo-lc-bar4" role="img" aria-label={`Stufe ${st.stage} von 4`} data-tone={artTone(methodArt(m.id, null))}><span style={{ inlineSize: `${st.stage * 25}%` }} /></span></span>
            <em>{st.stage}/4</em></li>))}</ul>
        <details className="fo-coach-alt"><summary>Kommen später ({later.length})</summary><ul className="fo-lc-kit">{later.map(m => <li key={m.id}><span className="fo-lc-kit__icon" data-tone="lavender"><Art id={methodArt(m.id, null)} size="thumb" /></span><span className="fo-lc-kit__text"><strong>{m.title}</strong><small>{m.status === "review" ? "wird noch geprüft" : "wird noch erforscht"}</small></span></li>)}</ul></details>
      </section>
    </div>
  );
}

/* ── Deine Lernentwicklung (view 10) and Erfolge: from stored journeys only ──────────────────────── */
const STAIR_TONES = ["coral", "mint", "mango", "sky"];
const STAGE_NOW = [
  "Starte einen Lernweg – dann siehst du hier, wie du mit jeder Methode vorankommst.",
  "Du hast eine Methode ausprobiert. Zieh sie einmal ganz durch, dann verstehst du sie.",
  "Du kennst den Weg schon. Jetzt geht es darum, sie an verschiedenen Tagen zu nutzen.",
  "Du verstehst die Grundlagen schon. Jetzt geht es darum, dass du sie auch ohne Hilfe anwenden kannst.",
  "Du nutzt deine Methode über Wochen und schaffst es allein. Stark!",
];
export function Development({ records, tasks }: { records: learning.JourneyRecord[]; tasks: Task[] }) {
  const counts = learning.stairCounts(records);
  const top = ([4, 3, 2, 1] as const).find(k => counts[k] > 0) ?? 0;
  const byTask = new Map(tasks.map(t => [t.id, { type: learning.classify({ title: t.title, subject: t.subject, details: t.details }), dueOn: t.dueOn }]));
  const wins = learning.achievements(records, byTask);
  const art: Record<learning.AchievementId, CoachArtId> = { effort: "achievement-effort", prepared: "achievement-prepared", project: "achievement-project" };
  const used = [...new Set(records.map(r => r.methodId))].filter(id => (METHODS as Record<string, unknown>)[id]);
  return (
    <section aria-labelledby="lib-progress-h" id="lib-progress" className="fo-lc-card">
      <h2 id="lib-progress-h" className="fo-lc-h">Deine Lernentwicklung</h2>
      <ol className="fo-lc-stair" aria-label="Kompetenztreppe">
        {learning.STAGES.map((st, k) => <li key={st.stage} data-tone={STAIR_TONES[k]} data-on={st.stage <= top} data-current={st.stage === top}>
          {st.stage === top && <i className="fo-lc-stair__check" aria-hidden="true"><Check size={18} /></i>}
          <strong>{st.stage}</strong><span>{st.label}</span><small>{counts[st.stage] ? `${counts[st.stage]} ${counts[st.stage] === 1 ? "Methode" : "Methoden"}` : ""}</small></li>)}
      </ol>
      <div className="fo-lc-now"><Art id="achievement-effort" size="thumb" /><span>
        <strong>{top ? `Du ${["entdeckst", "verstehst", "übst", "wendest sicher an"][top - 1]} gerade.` : "Los geht’s!"}</strong><small>{STAGE_NOW[top]}</small></span></div>
      {used.length > 0 && <ul className="fo-lc-kit">{used.map(id => { const m = METHODS[id as MethodId], st = learning.methodStage(records, id); return (
        <li key={id}><span className="fo-lc-kit__icon" data-tone={artTone(methodArt(id, null))}><Art id={methodArt(id, null)} size="thumb" /></span>
          <span className="fo-lc-kit__text"><strong>{m.title}</strong><small>{learning.STAGES[st.stage - 1]?.label}{st.completed ? ` · ${st.completed}× geschafft an ${st.days} ${st.days === 1 ? "Tag" : "Tagen"}` : ""}</small>
            <span className="fo-lc-bar4" role="img" aria-label={`Stufe ${st.stage} von 4`} data-tone={artTone(methodArt(id, null))}><span style={{ inlineSize: `${st.stage * 25}%` }} /></span></span><em>{st.stage}/4</em></li>); })}</ul>}
      <h3 className="fo-lc-h3">Erfolge</h3>
      <ul className="fo-coach-wins">{wins.map(w => (
        <li key={w.id} data-earned={w.earned}><ArtField id={art[w.id]} size="card" /><strong>{w.title}</strong>
          <small>{w.earned ? "Geschafft!" : w.progress ?? "Noch offen"}</small><small>{w.how}</small></li>))}</ul>
    </section>
  );
}

/* ── Gedächtnispalast, Körperliste, Kette (view 6): stations with a term each, then recall in order.
   These methods stay locked (status "review") until the editorial release; the tool is ready for then. ── */
const STATION_PRESET: Record<"loci" | "body-list" | "chain", string[]> = {
  loci: ["Flur", "Küche", "Wohnzimmer", "Schlafzimmer"],
  "body-list": ["Kopf", "Schulter", "Hand", "Bauch", "Knie", "Fuß"],
  chain: ["", "", "", "", ""],
};
function StationsTool({ taskId, method, step, dispatch }: { taskId: string; method: "loci" | "body-list" | "chain"; step: string; dispatch: Dispatch }) {
  const preset = STATION_PRESET[method];
  const [st, setSt] = useLocal(`familyos.stations.v1.${taskId}`, { route: "", places: preset, items: preset.map(() => ""), story: "" });
  const [shown, setShown] = useState<number>(0);
  const set = (k: "places" | "items", i: number, v: string) => setSt({ ...st, [k]: st[k].map((x, j) => j === i ? v.slice(0, 40) : x) });
  const house = method === "loci" && <figure className="fo-lc-house" aria-hidden="true"><ArtField id="loci" />
    {[0, 1, 2, 3].map(i => <span key={i} className={`fo-lc-house__n fo-lc-house__n--${i}`}>{i + 1}</span>)}</figure>;
  const list = (hide: boolean) => <ol className="fo-coach-stations">{st.places.map((p, i) => (method === "chain" ? st.items[i] : true) && (
    <li key={i}><span className="fo-coach-plan__n" aria-hidden="true">{i + 1}</span><span>{method === "chain" ? "" : <strong>{p}</strong>}{method === "chain" ? " " : " – "}{hide && i >= shown ? "?" : st.items[i] || "…"}</span></li>))}</ol>;
  const editPlaces = (method === "loci" && step === "stations") || (method === "body-list" && step === "stations");
  const editItems = (method === "loci" && step === "images") || (method === "body-list" && step === "link") || (method === "chain" && step === "order");
  if (method === "loci" && step === "route") return <div className="fo-coach-fields">{house}<label className="fo-coach-fields">Dein Weg<input className="fo-coach-input" value={st.route ?? ""} onChange={e => setSt({ ...st, route: e.target.value.slice(0, 40) })} placeholder="z. B. durch unsere Wohnung" /></label></div>;
  const recall = (method === "loci" && step === "walk") || step === "recall";
  if (editPlaces) return <div className="fo-coach-fields">{house}{st.places.map((p, i) => <label key={i}>{method === "loci" ? `Ort ${i + 1} auf deinem Weg` : `Station ${i + 1}`}<input className="fo-coach-input" value={p} onChange={e => set("places", i, e.target.value)} /></label>)}</div>;
  if (editItems) return <div className="fo-coach-fields">{house}{st.places.map((p, i) => <label key={i}>{method === "chain" ? `Begriff ${i + 1}` : `Was liegt bei „${p}“? Stell es dir groß und bunt vor.`}<input className="fo-coach-input" value={st.items[i]} onChange={e => set("items", i, e.target.value)} /></label>)}</div>;
  if (method === "chain" && step === "story") return <div className="fo-coach-fields">{list(false)}<label>Deine Geschichte<textarea className="fo-coach-text" rows={3} value={st.story} onChange={e => setSt({ ...st, story: e.target.value.slice(0, 400) })} /></label><small className="fo-live-small">Bleibt nur auf diesem Gerät.</small></div>;
  if (recall) return <div className="fo-coach-fields">{house}{list(true)}
    {shown < st.places.length ? <button type="button" className="fo-button fo-button--secondary" onClick={() => setShown(n => n + 1)}>Gewusst? Nächste Station zeigen</button>
      : <div className="fo-coach-choices" role="group" aria-label="Wie lief es?"><button type="button" onClick={() => dispatch({ t: "checked", correct: true })}>Alle in der richtigen Reihenfolge</button><button type="button" onClick={() => dispatch({ t: "checked", correct: false })}>Einer fehlte</button></div>}</div>;
  return null;
}

/** Erfolge (Tab, SPEC): Lernentwicklung and collectible milestones from the child's real journeys. */
export function Achievements({ family }: { family: LiveFamily }) {
  const { tasks } = useTasks();
  const me = family.members.find(m => m.isMe)!;
  const records = useLearningRecords();
  return (
    <div className="fo-live fo-lc">
      <header className="fo-lc-splash fo-lc-splash--small"><h1 className="fo-lc-h">Deine Erfolge</h1>
        <p className="fo-lc-claim">Was du mit dem Lerncoach schon geschafft hast. Jede Methode hat ihre eigene Treppe.</p></header>
      <Development records={records} tasks={tasks.filter(t => t.childId === me.personId)} />
      <KidRewards me={me.personId} tasks={tasks.filter(t => t.childId === me.personId)} />
    </div>
  );
}
