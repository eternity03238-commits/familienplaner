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
import { useMemo, useState } from "react";
import { ArrowLeft, Check, HandHelping, Lightbulb, Pause, Play, SkipForward, X } from "lucide-react";
import { learning } from "@familyos/planning";
import { addTaskByChild, announceChange, setTaskDone, useTasks, type Task } from "../../lib/live/entries.ts";
import { notifyRequest } from "../../lib/live/push-client.ts";
import { askCoach, clearJourney, MOEWEN_ENABLED, MOEWEN_URL, useJourney } from "../../lib/live/coach-client.ts";
import { berlinDate } from "../../lib/live/google-client.ts";
import type { LiveFamily } from "../../lib/live/session.ts";
import { coachArtSize, coachArtUrl, isCoachArt, type CoachArtId } from "../../lib/art/coach-art.ts";

const { METHODS, recommend, recommendable } = learning;
type MethodId = learning.MethodId;
type Rec = learning.Recommendation;

/** One original illustration (decorative: the text next to it says the same). */
function Art({ id, size = "card" }: { id: CoachArtId | null; size?: "hero" | "card" | "thumb" }) {
  if (!id) return null;
  const { width, height } = coachArtSize(id);
  // eslint-disable-next-line @next/next/no-img-element -- static WebP from public/, also in the Pages export
  return <img className={`fo-coach-art fo-coach-art--${size}`} src={coachArtUrl(id)} alt="" width={width} height={height} loading="lazy" decoding="async" />;
}
/** Picture for a method or special path (never built from task data). */
function methodArt(method: string | null, special: string | null): CoachArtId | null {
  if (special === "fractions") return "worked-example";
  if (special === "moewenflug-flashcards") return "flashcards";
  if (special === "moewenflug-lighthouse") return "test-prep";
  const img = method ? (METHODS as Record<string, { image: string } | undefined>)[method]?.image : null;
  return isCoachArt(img) ? img : null;
}
/** Picture for a task in lists: test, project or homework. */
function taskArt(t: Task): CoachArtId {
  const type = learning.classify({ title: t.title, subject: t.subject ?? null, details: t.details ?? null });
  return type === "exam" || type === "vocabulary" || type === "dictation" ? "test-prep" : type === "project" || type === "presentation" ? "school-project" : "homework";
}

const SELF: { v: learning.SelfCheck; label: string }[] = [{ v: "new", label: "Neu für mich" }, { v: "some", label: "Etwas bekannt" }, { v: "sure", label: "Sicher" }];

export function coachFor(t: Pick<Task, "title" | "subject" | "details" | "kind" | "seriesId" | "dueOn" | "planEventId">, today: string): Rec {
  return recommend({ title: t.title, subject: t.subject, details: t.details, kind: t.kind, isRoutine: !!t.seriesId && t.kind !== "school", dueOn: t.dueOn, isExamStep: !!t.planEventId }, { today });
}

/** /explore/lernen: with ?aufgabe=<id> the journey for that task, otherwise the method library and running journeys. */
export function LearningCoach({ family, taskId }: { family: LiveFamily; taskId: string | null }) {
  const { loading, tasks } = useTasks();
  const me = family.members.find(m => m.isMe)!;
  const task = taskId ? tasks.find(t => t.id === taskId && t.childId === me.personId) : undefined;
  if (!taskId) return <Library tasks={tasks.filter(t => t.childId === me.personId && !t.done)} />;
  if (loading) return <p className="fo-live-small" role="status">Wird geladen …</p>;
  // Missing, deleted or someone else's task: back to the overview (the database decides what is visible).
  if (!task) return <div className="fo-live"><p className="fo-kid-cheer">Diese Aufgabe gibt es nicht mehr.</p><Link className="fo-live-link" href="/explore/schule">Zu meinen Aufgaben</Link></div>;
  return <Coach task={task} family={family} />;
}

function Coach({ task, family }: { task: Task; family: LiveFamily }) {
  const today = berlinDate(new Date());
  const rec = useMemo(() => coachFor(task, today), [task, today]);
  const { journey, dispatch, start, reset } = useJourney(task.id);
  const [method, setMethod] = useState<MethodId | null>(rec.primary);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const finishTask = () => void setTaskDone(task.id, true).then(r => { if (r.ok) { dispatch({ t: "complete" }); announceChange(); setDoneMsg("Aufgabe erledigt. Stark!"); } });

  if (doneMsg || task.done) return (
    <div className="fo-live"><section className="fo-coach-card" aria-live="polite"><h1>{doneMsg ?? "Schon erledigt ✓"}</h1>
      <Link className="fo-button fo-button--primary" href="/explore/schule">Zurück zu meinen Aufgaben</Link></section></div>);

  // Intro: suggestion with reason, alternatives, direct completion – nothing is forced.
  if (!journey || journey.state === "completed" || journey.state === "cancelled") {
    const m = method ? METHODS[method] : null;
    const special = method === rec.primary ? rec.special : null;
    const steps = special === "fractions" ? ["warmup", "try", "similar", "self"] : special?.startsWith("moewenflug") ? ["open", "back"] : (m?.steps.map(s => s.id) ?? []);
    return (
      <div className="fo-live">
        <header className="fo-viewhead"><p className="fo-eyebrow">Lerncoach</p><h1>{task.title}</h1></header>
        <section className="fo-coach-card" aria-labelledby="coach-intro">
          <Art id={methodArt(method, special) ?? taskArt(task)} size="hero" />
          {m ? <>
            <h2 id="coach-intro">{special === "moewenflug-flashcards" ? "In Möwenflug üben" : special === "moewenflug-lighthouse" ? "Testvorbereitung im Leuchtturm" : special === "fractions" ? "Brüche verstehen" : m.title}</h2>
            <p>{method === rec.primary ? rec.reason : m.short}</p>
            <p className="fo-live-small">Etwa {m.minutes} Minuten · du kannst jederzeit pausieren</p>
            {rec.warnings.map(w => <p key={w} className="fo-status fo-status--warning">{w}</p>)}
            <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={() => { start(method!, steps.length ? steps : ["s"], special); }}>
              <Play size={18} aria-hidden="true" />Mit Lerncoach starten</button>
          </> : <><h2 id="coach-intro">Direkt loslegen</h2><p>{rec.reason}</p></>}
          {(rec.alternatives.length > 0 || (rec.primary && method !== rec.primary)) && (
            <details className="fo-coach-alt"><summary>Andere Methode wählen</summary>
              <ul>{[rec.primary, ...rec.alternatives].filter((x): x is MethodId => !!x && x !== method && recommendable(METHODS[x])).map(id => (
                <li key={id}><button type="button" className="fo-live-link" onClick={() => setMethod(id)}>{METHODS[id].title}<small> – {METHODS[id].short}</small></button></li>))}
              </ul></details>)}
          <button type="button" className="fo-button fo-button--secondary" onClick={finishTask}><Check size={18} aria-hidden="true" />Schon erledigt</button>
        </section>
        <Link className="fo-live-link" href="/explore/schule">Zurück</Link>
      </div>
    );
  }

  const paused = journey.state === "paused";
  return (
    <div className="fo-live">
      <header className="fo-viewhead"><p className="fo-eyebrow">{METHODS[journey.methodId as MethodId]?.title ?? "Lernweg"}</p><h1>{task.title}</h1></header>
      {paused ? (
        <section className="fo-coach-card" aria-labelledby="coach-paused"><Art id="pause" size="hero" /><h2 id="coach-paused">Pause</h2>
          <p>Dein Stand ist gespeichert. Trink etwas, beweg dich kurz.</p>
          <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={() => dispatch({ t: "resume" })}><Play size={18} aria-hidden="true" />Weiter</button>
          <button type="button" className="fo-button fo-button--secondary" onClick={finishTask}><Check size={18} aria-hidden="true" />Aufgabe erledigt</button>
        </section>
      ) : journey.special === "fractions" ? <FractionPath task={task} journey={journey} dispatch={dispatch} onFinish={finishTask} family={family} />
        : journey.special?.startsWith("moewenflug") ? <MoewenPath task={task} mode={journey.special === "moewenflug-lighthouse" ? "lighthouse" : "flashcards"} onFinish={finishTask} onFallback={() => { reset(); setMethod("flashcards"); }} />
        : journey.methodId === "five-step-reading" ? <ReadingPath task={task} journey={journey} dispatch={dispatch} onFinish={finishTask} family={family} />
        : <GenericPath task={task} journey={journey} dispatch={dispatch} onFinish={finishTask} family={family} />}
      {!paused && <Controls journey={journey} dispatch={dispatch} onStop={() => { dispatch({ t: "cancel" }); clearJourney(task.id); reset(); }} />}
    </div>
  );
}

type Dispatch = (e: learning.JourneyAction) => void;
/** All steps done or skipped (the reducer keeps the index on the last step). */
const finished = (j: learning.Journey) => j.steps.every(s => s.state === "done" || s.state === "skipped");

function Controls({ journey, dispatch, onStop }: { journey: learning.Journey; dispatch: Dispatch; onStop: () => void }) {
  return (
    <nav className="fo-coach-controls" aria-label="Lernweg steuern">
      <button type="button" onClick={() => dispatch({ t: "back" })} disabled={journey.index === 0}><ArrowLeft size={18} aria-hidden="true" />Zurück</button>
      <button type="button" onClick={() => dispatch({ t: "skip" })}><SkipForward size={18} aria-hidden="true" />Überspringen</button>
      <button type="button" onClick={() => dispatch({ t: "pause" })}><Pause size={18} aria-hidden="true" />Pause</button>
      <button type="button" onClick={onStop}><X size={18} aria-hidden="true" />Beenden</button>
    </nav>
  );
}

function Progress({ i, n, art = null }: { i: number; n: number; art?: CoachArtId | null }) {
  return <p className="fo-coach-progress" aria-label={`Schritt ${i + 1} von ${n}`}><Art id={art} size="thumb" />{Array.from({ length: n }, (_, k) => <span key={k} data-on={k <= i} aria-hidden="true" />)}<small>Schritt {i + 1} von {n}</small></p>;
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
      {journey.helpLevel < 3
        ? <button type="button" className="fo-live-link" disabled={busy} aria-busy={busy} onClick={() => void more()}><Lightbulb size={16} aria-hidden="true" />{shown.length ? "Noch ein Tipp" : "Tipp bitte"}</button>
        : asked ? <p className="fo-coach-asked"><Art id="help" size="thumb" />{adults[0]?.name ?? "Mama oder Papa"} weiß Bescheid und hilft dir.</p>
        : adults.length > 0 && <button type="button" className="fo-live-link" onClick={askParent}><HandHelping size={16} aria-hidden="true" />{adults[0].name} um Hilfe bitten</button>}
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
      <Progress i={journey.index} n={journey.steps.length} art="worked-example" />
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
      <Progress i={journey.index} n={journey.steps.length} art="reading" />
      <h2 id="rd-h">{cur?.goal ?? "Fertig"}</h2>
      {step === "overview" && <><p>{cur!.action}</p>
        <label htmlFor="rd-p">Der Text oder ein Abschnitt (abtippen oder einfügen)</label>
        <textarea id="rd-p" className="fo-coach-text" rows={5} value={passage} onChange={e => setPassage(e.target.value)} placeholder="Du kannst auch auf Papier arbeiten und das hier leer lassen." />
        {status !== "ok" && <p className="fo-live-small">{status === "missing" ? "Ohne Text kann ich dir beim Lesen nicht helfen – auf Papier geht es trotzdem." : "Etwas mehr Text wäre gut: zwei, drei Sätze reichen."}</p>}
        <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={async () => {
          if (status !== "missing") { const a = await askCoach({ action: "understand", subject: task.subject, task: task.title, excerpt: passage, methods: ["five-step-reading"] }); if (a?.action === "understand") setAskMsg(a.question ?? a.firstStep); }
          next();
        }}>Weiter</button></>}
      {step === "questions" && <><p>{cur!.action}</p>
        {askMsg && <p className="fo-coach-hint"><Lightbulb size={18} aria-hidden="true" />{askMsg}</p>}
        <label htmlFor="rd-q">Deine Frage an den Text</label>
        <input id="rd-q" className="fo-coach-input" value={question} onChange={e => setQuestion(e.target.value)} placeholder="z. B. Wie entstehen Vulkane?" />
        <div className="fo-coach-choices">{["Worum geht es?", "Warum ist das so?", "Was passiert danach?"].map(q => <button key={q} type="button" onClick={() => setQuestion(q)}>{q}</button>)}</div>
        <button type="button" className="fo-button fo-button--primary fo-coach-main" disabled={!question.trim()} onClick={next}>Weiter</button></>}
      {step === "read" && <><p>{cur!.action}</p>
        {passage && <p className="fo-live-small">{fit >= 0.5 ? "Dein Abschnitt passt zu deiner Frage." : "In deinem Abschnitt finde ich die Wörter aus deiner Frage kaum. Ist es die richtige Stelle?"}</p>}
        <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={next}>Stelle gefunden</button>
        <HelpLadder prepared={learning.READING_HINTS} task={task} family={family} journey={journey} dispatch={dispatch}
          ask={status === "ok" ? level => askCoach({ action: "help", subject: task.subject, step: `Frage: ${question}`, excerpt: passage, level }).then(a => a?.action === "help" ? a.text : null) : undefined} /></>}
      {step === "explain" && <><p>{cur!.action} Der Text ist jetzt ausgeblendet.</p>
        <label htmlFor="rd-e">Deine Erklärung (oder laut sagen und abhaken)</label>
        <textarea id="rd-e" className="fo-coach-text" rows={4} value={explain} onChange={e => setExplain(e.target.value)} />
        {copied > 0.6 && <p className="fo-live-small">Das klingt fast wie der Text. Versuch es mit deinen eigenen Worten.</p>}
        <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={next}>Erklärt</button></>}
      {step === "check" && <><p>{cur!.action}</p>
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
      <Art id={mode === "lighthouse" ? "test-prep" : "flashcards"} size="hero" />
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
function GenericPath({ task, journey, dispatch, onFinish, family }: { task: Task; journey: learning.Journey; dispatch: Dispatch; onFinish: () => void; family: LiveFamily }) {
  const m = METHODS[journey.methodId as MethodId];
  const step = m?.steps[journey.index];
  if (!m || !step || finished(journey))
    return <section className="fo-coach-card"><Finish journey={journey} dispatch={dispatch} topic={task.title} onFinish={onFinish} task={task} /></section>;
  const last = journey.index === m.steps.length - 1;
  return (
    <section className="fo-coach-card" aria-labelledby="gp-h">
      <Progress i={journey.index} n={m.steps.length} art={methodArt(m.id, null)} />
      <h2 id="gp-h">{step!.goal}</h2>
      <p className="fo-coach-action">{step!.action}</p>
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
      <button type="button" className="fo-button fo-button--primary fo-coach-main" onClick={onFinish}><Check size={18} aria-hidden="true" />Aufgabe erledigt</button>
      <button type="button" className="fo-button fo-button--secondary" onClick={() => dispatch({ t: "pause" })}>Später weitermachen</button>
    </div>
  );
}

/** Lernen without a task: start picture, running journeys, own tasks and the method library (Methodenkoffer). */
function Library({ tasks }: { tasks: Task[] }) {
  const running = tasks.filter(t => typeof localStorage !== "undefined" && localStorage.getItem(`familyos.journey.v1.${t.id}`));
  const own = tasks.filter(t => !t.seriesId || t.kind === "school").slice(0, 12);
  const released = Object.values(METHODS).filter(m => m.status === "released");
  const later = Object.values(METHODS).filter(m => m.status !== "released");
  return (
    <div className="fo-live fo-coach-world">
      <header className="fo-coach-hero">
        <Art id="learning-world" size="hero" />
        <h1>Dein Lerncoach</h1>
        <p>Wähle eine Aufgabe. Der Lerncoach zeigt dir, wie du anfangen kannst.</p>
      </header>
      <nav className="fo-coach-tiles" aria-label="Lernen">
        <a href="#lib-tasks"><Art id="homework" size="card" /><span>Meine Aufgaben</span></a>
        <a href="#lib-m"><Art id="methods" size="card" /><span>Lernmethoden</span></a>
      </nav>
      {running.length > 0 && <section aria-labelledby="lib-run"><h2 id="lib-run" className="fo-live-subhead">Weitermachen</h2>
        <ul className="fo-coach-list">{running.map(t => <li key={t.id}><Link href={`/explore/lernen?aufgabe=${t.id}`}><Art id={taskArt(t)} size="thumb" /><span>{t.title}</span></Link></li>)}</ul></section>}
      <section aria-labelledby="lib-tasks-h" id="lib-tasks"><h2 id="lib-tasks-h" className="fo-live-subhead">Meine Aufgaben</h2>
        {own.length ? <ul className="fo-coach-list">{own.map(t => <li key={t.id}><Link href={`/explore/lernen?aufgabe=${t.id}`}><Art id={taskArt(t)} size="thumb" /><span>{t.title}</span></Link></li>)}</ul>
          : <p className="fo-live-small">Gerade keine offenen Aufgaben. Gut gemacht!</p>}</section>
      <section aria-labelledby="lib-m-h" id="lib-m"><h2 id="lib-m-h" className="fo-live-subhead">Dein Methodenkoffer</h2>
        <ul className="fo-coach-methods">{released.map(m => <li key={m.id}><Art id={methodArt(m.id, null)} size="thumb" /><span><strong>{m.title}</strong><small>{m.short}</small></span></li>)}</ul>
        <details className="fo-coach-alt"><summary>Kommen später ({later.length})</summary><ul className="fo-coach-methods">{later.map(m => <li key={m.id}><Art id={methodArt(m.id, null)} size="thumb" /><span><strong>{m.title}</strong><small>{m.status === "review" ? "wird noch geprüft" : "wird noch erforscht"}</small></span></li>)}</ul></details>
      </section>
    </div>
  );
}
