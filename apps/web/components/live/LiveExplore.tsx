"use client";
/**
 * The child's real view on a paired device: own day, family events, tasks as missions to tick off.
 * Guarded by the device PIN (a convenience lock, ADR-0007). Reads only through RLS as the child.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, BookOpen, Camera, CheckCircle2, ChevronRight, Eye, Loader2, Lock, MapPin, Plus, Send, Trash2, X } from "lucide-react";
import { useCallback, useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { readHomeworkPhoto, type Proposal } from "../../lib/live/homework-client.ts";
import { looksLikeEvent, matchProposal } from "../../lib/live/homework-match.ts";
import { topicParts, useExamTopics } from "../../lib/live/exam-topics.ts";
import { notifyRequest } from "../../lib/live/push-client.ts";
import { isSchool, planKidDay, schoolList, stepLabel, studyPlans } from "../../lib/live/kid-plan.ts";
import { childProjects, KIND_LABEL, projectKind, suggestSteps, type ProjectKind, type StepDraft } from "../../lib/live/projects.ts";
import { PushSettings } from "./PushSettings.tsx";
import { WeekStrip } from "../WeekStrip.tsx";
import { Art, ArtField, artTone, taskArt } from "./CoachArt.tsx";
import { SwitchToParent } from "./SwitchToParent.tsx";
import { EmptyState, Skeleton } from "../EmptyState.tsx";
import { SectionHeading } from "../ui.tsx";
import { berlinDate, byDay, dayLabel, timeOf, useEvents, type CalEvent } from "../../lib/live/google-client.ts";
import { addEventByChild, addExamTopic, addTaskByChild, announceChange, deleteTask, planProject, requestSchoolRefresh, setTaskDone, useTasks, type Task } from "../../lib/live/entries.ts";
import { checkPin, hasPin, isOwnDevice, isUnlocked, lockNow, setOwnDevice, setPin } from "../../lib/live/pin.ts";
import type { LiveFamily } from "../../lib/live/session.ts";
import { PinPad } from "./PinPad.tsx";
import { MissionList, TimerDock, dueHint } from "./KidTasks.tsx";
import { MoodCard } from "./MoodCard.tsx";
import { KidGoalHero, KidRewards, KidStarChip } from "./Rewards.tsx";
import { TaktKnot } from "./TaktKnot.tsx";
import { familyColors, taktStreak, type PersonColor } from "../../lib/live/takt.ts";
import { taktLayerUrl } from "../../lib/art/paths.ts";
import { TaktColorPicker } from "./TaktColors.tsx";
import { createContext, useContext, useEffect } from "react";
import { savePersonLook, usePersonLook, useTaktColors, type World } from "../../lib/live/look-client.ts";
import { usePrefs, type Look } from "../Prefs.tsx";
import { Achievements, coachFor, LearningCoach } from "./LearningCoach.tsx";
import { ViewAsChild, useViewAs } from "../../lib/live/view-as.ts";
import { offerUndo } from "../../lib/live/undo.ts";
import { UndoToast } from "./UndoToast.tsx";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

/** ?aufgabe=<uuid> selects the task; anything else shows the library. */
function LearningRoute({ family }: { family: LiveFamily }) {
  const q = useSearchParams(), a = q.get("aufgabe");
  return <LearningCoach family={family} taskId={a && /^[0-9a-f-]{36}$/.test(a) ? a : null} focus={q.get("fokus") === "1"} />;
}

const PIN_EVENT = "familyos:pin";
const subscribePin = (fn: () => void) => { window.addEventListener(PIN_EVENT, fn); return () => window.removeEventListener(PIN_EVENT, fn); };
const pinState = () => (isOwnDevice() ? "open" : !hasPin() ? "none" : isUnlocked() ? "open" : "locked");
const notifyPin = () => window.dispatchEvent(new Event(PIN_EVENT));

export function LiveExplore({ family }: { family: LiveFamily }) {
  const state = useSyncExternalStore(subscribePin, pinState, () => "locked" as const);
  const me = family.members.find(m => m.isMe)!;
  if (state !== "open") return <PinGate name={me.name} mode={state} />;
  return <ChildViews family={family} />;
}

/* ---- Kinderansicht für Eltern: genau die Ansicht des gewählten Kindes, nur zum Anschauen. ----
   Daten kommen aus den Abfragen, die Eltern ohnehin sehen dürfen (RLS); Schreiben ist ausgeblendet oder gesperrt.
   Die Sperre ist reine Bedienung – Rechte prüft weiterhin nur der Server. */
// Eltern dürfen abhaken und wieder öffnen (data-tick, mit „Rückgängig“); Eintragen, Lerncoach und Einstellungen nicht.
const VIEW_OK = ".fo-week__day, .fo-kid-open, dialog [aria-label='Schließen'], summary, [data-tick]";
export function LiveExploreAs({ family, childId }: { family: LiveFamily; childId: string }) {
  const child = family.members.find(m => m.personId === childId);
  const [hint, setHint] = useState(false);
  if (!child) return null;
  const asChild: LiveFamily = { ...family, members: family.members.map(m => ({ ...m, isMe: m.personId === childId })) };
  // Clicks on anything that would change data are stopped here (capture phase), with a short explanation.
  const guard = (e: React.SyntheticEvent) => {
    const el = (e.target as HTMLElement).closest("button, input, select, textarea, label, a[href^='http']");
    if (!el || el.closest(VIEW_OK)) return;
    if (el.matches("input[type='text'], input[type='search'], input:not([type]), textarea") && e.type === "click") return;
    e.preventDefault(); e.stopPropagation(); setHint(true);
  };
  return (
    <ViewAsChild.Provider value={childId}>
      <p className="fo-viewas-note" role="status">{hint
        ? `Eintragen und Lerncoach bleiben bei ${child.name}. Abhaken und wieder öffnen kannst du.`
        : `So sieht ${child.name} familyOS. Du kannst Aufgaben abhaken oder wieder öffnen.`}</p>
      <div className="fo-viewas" onClickCapture={guard} onSubmitCapture={e => { e.preventDefault(); e.stopPropagation(); setHint(true); }}>
        <ChildViews family={asChild} key={childId} />
      </div>
      <UndoToast />
    </ViewAsChild.Provider>
  );
}

function PinGate({ name, mode }: { name: string; mode: "none" | "locked" }) {
  const [error, setError] = useState<string | null>(null);
  const [fails, setFails] = useState(0);
  const [first, setFirst] = useState<string | null>(null);
  const [waitUntil, setWaitUntil] = useState(0);
  const onPin = useCallback((pin: string) => {
    if (mode === "none") {
      if (!first) { setFirst(pin); setError(null); return; }
      if (pin !== first) { setFirst(null); setError("Die PINs sind nicht gleich. Bitte noch einmal."); return; }
      void setPin(pin).then(notifyPin);
      return;
    }
    if (Date.now() < waitUntil) { setError("Kurz warten, dann noch einmal versuchen."); return; }
    void checkPin(pin).then(ok => {
      if (ok) { notifyPin(); return; }
      const n = fails + 1;
      setFails(n);
      if (n >= 5) { setWaitUntil(Date.now() + 30_000); setFails(0); setError("Fünfmal falsch. Bitte 30 Sekunden warten."); }
      else setError("Falsche PIN. Versuch es noch einmal.");
    });
  }, [mode, first, fails, waitUntil]);
  return (
    <div className="fo-live fo-live--pin">
      <PinPad title={mode === "none" ? (first ? "Noch einmal" : `Hallo ${name}!`) : `Hallo ${name}!`}
        hint={mode === "none" ? (first ? "Gib deine neue PIN zur Sicherheit noch einmal ein." : "Wähle eine geheime PIN aus 4 Ziffern.") : "Gib deine PIN ein."}
        error={error} onComplete={onPin} />
      {mode === "none" && !first && <button type="button" className="fo-button fo-button--secondary" onClick={() => { setOwnDevice(true); notifyPin(); }}>
        Ohne PIN – das ist mein eigenes iPhone mit Face ID</button>}
      <p className="fo-live-small">PIN vergessen? Mama oder Papa können das Gerät abmelden und neu verbinden.</p>
      <SwitchToParent childName={name} />
    </div>
  );
}

/** On open and when the app comes back to the front: ask for fresh school data (server limits to every 15 min). */
function useSchoolRefresh() {
  useEffect(() => {
    const ask = () => { if (document.visibilityState === "visible") void requestSchoolRefresh(); };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => document.removeEventListener("visibilitychange", ask);
  }, []);
}

const WorldCtx = createContext<{ world: World; setWorld: (w: World) => void }>({ world: "observatory", setWorld: () => {} });

function ChildViews({ family }: { family: LiveFamily }) {
  const viewAs = useViewAs();
  return viewAs ? <ChildView family={family} /> : <OwnViews family={family} />;
}
/** Only on the child's own device: its look, fresh school data and the timer. */
function OwnViews({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe)!;
  const look = usePersonLook(me.personId);
  useSchoolRefresh();
  return <WorldCtx.Provider value={look}><ChildView family={family} /><TimerDock /><UndoToast /></WorldCtx.Provider>;
}

function ChildView({ family }: { family: LiveFamily }) {
  const path = usePathname().replace(/\/$/, "");
  if (path.endsWith("/kalender")) return <ChildCalendar />;
  if (path.endsWith("/missionen")) return <ChildMissions family={family} />;
  if (path.endsWith("/schule")) return <ChildSchool family={family} />;
  if (path.endsWith("/projekt")) return <ChildProjects family={family} />;
  if (path.endsWith("/erfolge")) return <Achievements family={family} />;
  if (path.endsWith("/profil")) return <ChildProfile family={family} />;
  if (path.endsWith("/lernen")) return <Suspense fallback={null}><LearningRoute family={family} /></Suspense>;
  return <ChildToday family={family} />;
}

const today = () => berlinDate(new Date());
/** Back from the Lerncoach or Möwenflug (?aufgabe=<uuid>): that task's sheet opens again. */
function useReturnTask() {
  const [v] = useState(() => { const a = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("aufgabe"); return a && /^[0-9a-f-]{36}$/.test(a) ? a : undefined; });
  return v;
}
const rangeFor = (days: number) => {
  const d = today();
  return { day: d, from: new Date(Date.parse(`${d}T00:00:00Z`) - 2 * 3600e3).toISOString(), to: new Date(Date.parse(`${d}T00:00:00Z`) + days * 86_400_000).toISOString() };
};

/**
 * Mein Tag (Sprint 2, A3) answers three questions: Was muss ich heute? (Schule, dann Missionen, one progress bar) ·
 * Was kommt bald? (Lernpläne, erkanntes Projekt) · Fertig? (cheer + "Wenn du Lust hast"). Today's events sit in the hero.
 */
function ChildToday({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe)!;
  const viewAs = useViewAs();
  const returnTo = useReturnTask();
  const [range] = useState(() => rangeFor(1));
  const ev = useEvents(range.from, range.to);
  const { loading, tasks } = useTasks();
  const { look } = usePrefs();
  const todays = byDay(ev.events, range.day, 1)[0].events;
  const mine = tasks.filter(t => t.childId === me.personId);
  const plan = planKidDay(mine, range.day);
  const school = plan.today.filter(isSchool), missions = plan.today.filter(t => !isSchool(t));
  const { colors: famColors } = useTaktColors(family.members);
  const myColor = famColors[me.personId] ?? familyColors([{ personId: me.personId, role: "child" }], { [me.personId]: look })[me.personId];
  const streak = taktStreak(mine, range.day);
  const asks = tasks.filter(t => t.childId !== me.personId && t.createdBy === me.personId);
  // Heute answers "Was mache ich jetzt?": one next task up front, today's list, nothing about later days (that is the Planer).
  const next = school[0] ?? missions[0] ?? null;
  const nextCoach = next ? coachFor(next, range.day) : null;
  const [busy, setBusy] = useState(false);
  const tick = (t: Task) => { setBusy(true); void setTaskDone(t.id, true).then(r => { setBusy(false); if (r.ok) { offerUndo(t.id, t.title, true); announceChange(); } }); };
  return (
    <div className="fo-live fo-lc fo-kid-home">
      <header className="fo-home-hero" aria-labelledby="kid-hello">
        <div className="fo-home-hero__top">
          <p className="fo-home-date"><Link href="/explore/kalender" className="fo-home-date__link">{dayLabel(range.day)}</Link></p>
          <KidStarChip me={me.personId} />
        </div>
        <h1 id="kid-hello">Hallo {me.name}!</h1>
        <p className="fo-lc-claim">{loading ? "" : plan.allDone ? (plan.total === 0 ? "Heute ist frei." : "Geschafft! Für heute ist alles erledigt.")
          : plan.open === 0 ? `Heute alles geschafft! Noch ${plan.late.length === 1 ? "eine Sache" : `${plan.late.length} Sachen`} von früher.`
          : `Noch ${plan.open} ${plan.open === 1 ? "Aufgabe" : "Aufgaben"} für heute.`}</p>
        {!ev.loading && todays.length > 0 && <p className="fo-home-events">{todays.slice(0, 2).map(e => `${e.allDay ? "" : `${timeOf(e.startsAt!)} `}${e.title}`).join(" · ")}</p>}
        <div className="fo-home-takt">
          <TaktKnot size={72} label="Familien-Takt: dein Teil leuchtet" mutedOthers={me.personId}
            parts={family.members.map(m => m.personId === me.personId
              ? { id: m.personId, name: m.name, color: myColor, done: plan.doneCount, total: plan.total }
              : { id: m.personId, name: "", color: famColors[m.personId] ?? "violet", done: 1, total: 1 })} />
          <span>
            <strong>{plan.total ? (plan.doneCount === plan.total ? "Alles für heute geschafft" : `${plan.doneCount} von ${plan.total} geschafft`) : "Heute frei"}</strong>
            <span className="fo-home-bar" style={{ ["--c" as string]: `var(--fo-person-${myColor})`, ["--p" as string]: `${plan.total ? Math.round((plan.doneCount / plan.total) * 100) : 100}%` } as React.CSSProperties}
              role="img" aria-label={`${plan.doneCount} von ${plan.total} geschafft`}><span /></span>
            {streak >= 2 && <small>{streak} Tage in Folge alles geschafft</small>}
          </span>
        </div>
        <details className="fo-takt-help">
          <summary>Was ist der Familien-Takt?</summary>
          <p className="fo-live-small">Das Zeichen ist eure Familie: Jede Form gehört einer Person, deine ist {myColor === "coral" ? "die rote" : myColor === "lilac" ? "die fliederfarbene" : "deine Farbe"}. Jeder füllt seine Form mit seinen eigenen Aufgaben. Wenn alle fertig sind, ist das Zeichen ganz. Niemand vergleicht, ihr schafft es zusammen.</p>
        </details>
        <KidGoalHero />
      </header>
      {loading ? <Skeleton lines={3} label="Aufgaben werden geladen" /> : <>
        {next && <section className="fo-lc-card" aria-labelledby="home-next">
          <h2 id="home-next">Als Nächstes</h2>
          <div className="fo-lc-strategy" data-tone={artTone(taskArt(next))}>
            <Art id={taskArt(next)} size="card" eager />
            <span><strong>{next.title}</strong><small>{[next.subject, `fällig ${dueHint(next.dueOn, range.day)}`].filter(Boolean).join(" · ")}</small></span>
          </div>
          {nextCoach && (nextCoach.primary || nextCoach.special)
            ? <Link className="fo-button fo-button--primary fo-coach-main" href={`/explore/lernen?aufgabe=${next.id}`}>Mit Lerncoach starten</Link>
            : <button type="button" data-tick className="fo-button fo-button--primary fo-coach-main" disabled={busy} onClick={() => tick(next)}>Geschafft</button>}
        </section>}
        <section className="fo-lc-card" aria-labelledby="kid-missions">
          <h2 id="kid-missions">Heute zu tun</h2>
          {plan.allDone
            ? <div className="fo-home-done"><ArtField id="home-progress" size="card" />
                <p className="fo-lc-lead">{plan.total > 0 ? "Alles für heute geschafft!" : "Für heute steht nichts an."}</p>
                <Link className="fo-button fo-button--secondary" href="/explore/schule">Im Planer schauen, was als Nächstes kommt</Link></div>
            : <>
                {school.length > 0 && <><h3 className="fo-live-subhead">Schule</h3><MissionList tasks={school} today={range.day} school openId={returnTo} /></>}
                {missions.length > 0 && <><h3 className="fo-live-subhead">Jeden Tag</h3><MissionList tasks={missions} today={range.day} openId={returnTo} /></>}
              </>}
        </section>
        {plan.done.length > 0 && <DoneDrawer tasks={plan.done} />}
      </>}
      <KidRewards me={me.personId} tasks={mine} />
      {!viewAs && <MoodCard />}
      {asks.length > 0 && <Requests tasks={asks} family={family} />}
    </div>
  );
}

/** Schule: open homework by day, learning plans, projects (A2). */
function ChildSchool({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe)!;
  const viewOnly = !!useViewAs();
  const { loading, tasks } = useTasks();
  const day = today();
  const mine = tasks.filter(t => t.childId === me.personId);
  const plans = studyPlans(mine, day), proj = childProjects(mine, day);
  const returnTo = useReturnTask();
  // Planer answers "Was kommt wann?": the week ahead (today is on Heute), entering homework, tests, projects, later.
  const week = Array.from({ length: 7 }, (_, i) => addDays(day, i));
  const openOn = Object.fromEntries(week.map(d => [d, mine.filter(t => !t.done && t.dueOn === d && !t.seriesId && !t.planEventId && !t.parentTaskId).length]));
  const firstBusy = week.slice(1).find(d => openOn[d] > 0) ?? week[1];
  const [peek, setPeek] = useState(firstBusy);
  const peekTasks = mine.filter(t => t.dueOn === peek && !t.seriesId && !t.planEventId && !t.parentTaskId);
  const later = schoolList(mine.filter(t => !t.done && isSchool(t) && !t.planEventId && !t.parentTaskId && (t.dueOn === null || t.dueOn > week[6])), day);
  const unplanned = proj.toPlan[0];
  return (
    <div className="fo-live fo-lc">
      <header className="fo-lc-splash fo-lc-splash--small"><h1 className="fo-lc-h">Dein Planer</h1>
        <p className="fo-lc-claim">Was kommt wann? Hausaufgaben, Tests und Projekte.</p></header>
      {loading ? <Skeleton lines={3} label="Planer wird geladen" /> : <>
        <section className="fo-lc-card" aria-labelledby="plan-week">
          <h2 id="plan-week">Deine Woche</h2>
          <WeekStrip days={week} value={peek} onChange={setPeek} label="Tag der Woche ansehen" marks={openOn} today={day} />
          <h3 className="fo-live-subhead">{peek === day ? "Heute fällig" : `Fällig ${dayLabel(peek)}`}</h3>
          {peekTasks.length ? <MissionList tasks={peekTasks} today={day} openId={returnTo} /> : <p className="fo-live-small">An dem Tag ist nichts fällig.</p>}
        </section>
        {!viewOnly && <section className="fo-lc-card" aria-labelledby="plan-add"><h2 id="plan-add">Eintragen</h2><KidAdd family={family} /></section>}
        {plans.length > 0 && <section className="fo-lc-card" aria-labelledby="plan-tests"><h2 id="plan-tests">Tests und Lernpläne</h2>
          {plans.map(p => <StudyPlanCard key={p.eventId} plan={p} today={day} />)}</section>}
        <section className="fo-lc-card" aria-labelledby="plan-proj"><h2 id="plan-proj">Projekte</h2>
          <Link className="fo-lc-strategy fo-plan-proj" data-tone="coral" href="/explore/projekt"><Art id="project-plan" size="card" />
            <span><strong>{unplanned ? `${KIND_LABEL[unplanned.kind]} erkannt: ${unplanned.project.title}` : "Deine Projekte"}</strong>
              <small>{unplanned ? `${dueHint(unplanned.project.dueOn, day)} · Jetzt in kleine Schritte aufteilen` : `${proj.planned.length ? `${proj.planned.length} geplant` : "Keins geplant"}${proj.toPlan.length ? ` · ${proj.toPlan.length} zu planen` : ""}`}</small></span></Link>
        </section>
        {later.length > 0 && <section className="fo-lc-card" aria-labelledby="plan-later"><h2 id="plan-later">Später</h2>
          <MissionList tasks={later} today={day} openId={returnTo} /></section>}
      </>}
    </div>
  );
}

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);


/** One class test: progress over its study steps, the next step up front, all steps foldable to tick off early. */
function StudyPlanCard({ plan, today }: { plan: ReturnType<typeof studyPlans<Task>>[number]; today: string }) {
  const topic = useExamTopics([plan.eventId])[plan.eventId];
  const kind = plan.steps.some(s => s.title.includes("-Test: ")) ? "Test" : "Arbeit";
  const total = plan.steps.length, left = plan.testDay === today ? "heute" : plan.testDay === addDays(today, 1) ? "morgen" : `am ${dayLabel(plan.testDay)}`;
  return (
    <article className="fo-kid-plan" aria-label={`Lernplan ${plan.subject}`}>
      <p className="fo-kid-plan__head"><BookOpen size={20} aria-hidden="true" /><strong>{plan.subject}-{kind} {left}</strong><span>{plan.done} von {total} ✓</span></p>
      <div className="fo-kid-progress" role="img" aria-label={`${plan.done} von ${total} Lernschritten geschafft`}>
        <span style={{ inlineSize: `${(plan.done / total) * 100}%` }} />
      </div>
      {topic && <TopicText topic={topic} />}
      <p className="fo-live-small">{plan.next
        ? <>Als Nächstes: <strong>{stepLabel(plan.next.title)}</strong> ({dueHint(plan.next.dueOn, today)})</>
        : "Alles gelernt – du bist bereit! 💪"}</p>
      <details className="fo-kid-done">
        <summary>Alle Schritte ansehen</summary>
        <MissionList tasks={plan.steps.map(s => ({ ...s, title: stepLabel(s.title) }))} today={today} />
      </details>
    </article>
  );
}

/** "Was drankommt": the full text from beste.schule and the homework diary, one line per part. */
export function TopicText({ topic }: { topic: string }) {
  const parts = topicParts(topic);
  return (
    <div className="fo-topic">
      <p className="fo-topic__head">Was drankommt</p>
      {parts.length > 1 ? <ul>{parts.map((p, i) => <li key={i}>{p}</li>)}</ul> : <p>{topic}</p>}
    </div>
  );
}

/** Finished missions, folded away; tapping one un-ticks it (mistakes happen). */
function DoneDrawer({ tasks }: { tasks: Task[] }) {
  return (
    <details className="fo-kid-done">
      <summary><CheckCircle2 size={18} aria-hidden="true" />Erledigt ({tasks.length})</summary>
      <ul>
        {tasks.map(t => (
          <li key={t.id}>
            <button type="button" data-tick onClick={() => void setTaskDone(t.id, false).then(r => { if (r.ok) { offerUndo(t.id, t.title, false); announceChange(); } })} aria-label={`„${t.title}“ wieder öffnen`}>
              <CheckCircle2 size={20} aria-hidden="true" /><span>{t.title}</span><small>Wieder öffnen</small>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Events({ events }: { events: CalEvent[] }) {
  return (
    <ul className="fo-live-events">
      {events.map(e => (
        <li key={e.id}>
          <span className="fo-live-events__time">{e.allDay ? "Ganztägig" : `${timeOf(e.startsAt!)}–${timeOf(e.endsAt!)}`}</span>
          <span><strong>{e.title}</strong>
            {e.visibility === "family" && <small className="fo-live-who">Familie</small>}
            {e.location && <small><MapPin size={12} aria-hidden="true" /> {e.location}</small>}</span>
          <span />
        </li>
      ))}
    </ul>
  );
}

function ChildCalendar() {
  const [range] = useState(() => rangeFor(7));
  const ev = useEvents(range.from, range.to);
  return (
    <div className="fo-live">
      <header className="fo-viewhead"><h1>Meine Woche</h1></header>
      {ev.loading ? <Skeleton lines={4} label="Termine werden geladen" /> : byDay(ev.events, range.day, 7).map(d => (
        <section key={d.day} aria-label={dayLabel(d.day)}>
          <SectionHeading level={3} title={d.day === range.day ? `Heute, ${dayLabel(d.day)}` : dayLabel(d.day)} />
          {d.events.length ? <Events events={d.events} /> : <p className="fo-live-small">Nichts geplant.</p>}
        </section>
      ))}
    </div>
  );
}

function ChildMissions({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe)!;
  const viewOnly = !!useViewAs();
  const { loading, tasks } = useTasks();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
  const mine = tasks.filter(t => t.childId === me.personId);
  // Routines appear once: the next open occurrence of each series (from today on), with "täglich" etc. next to it.
  const seen = new Set<string>();
  const open = mine.filter(t => !t.done && !isSchool(t) && !(t.seriesId && t.dueOn !== null && t.dueOn < today))
    .sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999"))
    .filter(t => !t.seriesId || (!seen.has(t.seriesId) && !!seen.add(t.seriesId)));
  const done = planKidDay(mine, today).done.filter(t => !isSchool(t));
  const asks = tasks.filter(t => t.childId !== me.personId && t.createdBy === me.personId);
  return (
    <div className="fo-live">
      <header className="fo-viewhead"><h1>Missionen</h1><p>Routinen und Extras – Schulsachen findest du unter Schule.</p></header>
      {!viewOnly && <KidAdd family={family} />}
      {loading ? <Skeleton lines={3} label="Missionen werden geladen" /> : open.length ? <MissionList tasks={open} today={today} /> : <p className="fo-kid-cheer">Keine offenen Missionen. 🌟</p>}
      {!loading && done.length > 0 && <DoneDrawer tasks={done} />}
      {asks.length > 0 && <Requests tasks={asks} family={family} />}
    </div>
  );
}

/** Requests the child sent to a parent; it sees when they are done and can take back open ones. */
function Requests({ tasks, family }: { tasks: Task[]; family: LiveFamily }) {
  const name = (id: string) => family.members.find(m => m.personId === id)?.name ?? "";
  return (
    <section aria-labelledby="kid-asks">
      <SectionHeading id="kid-asks" title="Deine Bitten" />
      <ul className="fo-kid-asks">
        {tasks.map(t => (
          <li key={t.id} data-done={t.done}>
            {t.done ? <CheckCircle2 size={22} aria-hidden="true" /> : <Send size={20} aria-hidden="true" />}
            <span><strong>{t.title}</strong><small>{t.done ? `${name(t.childId)} hat es erledigt` : `an ${name(t.childId)}${t.dueOn ? `, bis ${dayLabel(t.dueOn)}` : ""}`}</small></span>
            {!t.done && <button type="button" className="fo-live-icon" aria-label={`Bitte „${t.title}“ zurücknehmen`}
              onClick={() => { if (window.confirm(`Bitte „${t.title}“ zurücknehmen?`)) void deleteTask(t.id).then(announceChange); }}>
              <Trash2 size={16} aria-hidden="true" />
            </button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The wow moment: photograph the homework diary, check the proposals, one tap saves them. */
function PhotoTasks({ me, onDone }: { me: string; onDone: (text: string) => void }) {
  const file = useRef<HTMLInputElement>(null);
  // Abgleich: what is already there (beste.schule, earlier photos) and which tests a line belongs to.
  const { tasks } = useTasks();
  const mine = tasks.filter(t => t.childId === me);
  const exams = studyPlans(mine, today()).map(p => ({ eventId: p.eventId, subject: p.subject, testDay: p.testDay }));
  const matchAt = (items: Proposal[], k: number) => matchProposal(items[k], mine.filter(t => !t.done), exams, items.slice(0, k));
  const uid = useId();
  const [state, setState] = useState<{ kind: "idle" } | { kind: "reading" } | { kind: "review"; items: (Proposal & { keep: boolean; asEvent: boolean })[]; note: string | null } | { kind: "error"; text: string }>({ kind: "idle" });
  const [saving, setSaving] = useState(false);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setState({ kind: "reading" });
    const r = await readHomeworkPhoto(f);
    if (file.current) file.current.value = "";
    if (!r.ok) { setState({ kind: "error", text: r.message }); return; }
    // Lines that are already there start unticked; the child can still tick them.
    setState({ kind: "review", items: r.proposals.map((p, k, all) => ({ ...p, keep: matchAt(all, k).kind !== "duplicate", asEvent: looksLikeEvent(p) })), note: r.note });
  };
  const save = async () => {
    if (state.kind !== "review" || saving) return;
    setSaving(true);
    let ok = 0, topics = 0, events = 0, failed: string | null = null;
    for (let k = 0; k < state.items.length; k++) {
      const i = state.items[k];
      if (!i.keep || !i.title.trim()) continue;
      const m = matchAt(state.items, k);
      if (i.asEvent && m.kind !== "exam") {
        if (!i.dueOn) { failed ??= `Für „${i.title}“ fehlt der Tag.`; continue; }
        const r = await addEventByChild(i.title.trim(), i.dueOn, i.details?.trim() || null); if (r.ok) events++; else failed ??= r.message; continue;
      }
      if (m.kind === "exam") { const r = await addExamTopic(m.eventId, m.topic); if (r.ok) topics++; else failed ??= r.message; continue; }
      const r = await addTaskByChild(me, i.title.trim(), i.dueOn, i.details?.trim() || null); if (r.ok) ok++; else failed ??= r.message;
    }
    setSaving(false); announceChange();
    if (failed) { setState({ kind: "error", text: `${ok} eingetragen. ${failed}` }); return; }
    setState({ kind: "idle" });
    const parts = [ok ? (ok === 1 ? "1 Aufgabe eingetragen" : `${ok} Aufgaben eingetragen`) : "", events ? (events === 1 ? "1 Termin im Kalender" : `${events} Termine im Kalender`) : "", topics ? (topics === 1 ? "1 Test ergänzt – dein Lernplan kennt jetzt das Thema" : `${topics} Tests ergänzt – deine Lernpläne kennen jetzt die Themen`) : ""].filter(Boolean);
    onDone(parts.length ? `${parts.join(", ")} 📸` : "Nichts Neues – alles stand schon da.");
  };
  const edit = (k: number, patch: Partial<Proposal & { keep: boolean; asEvent: boolean }>) =>
    setState(s => s.kind === "review" ? { ...s, items: s.items.map((it, i) => i === k ? { ...it, ...patch } : it) } : s);
  return (
    <>
      <input ref={file} id={`${uid}-f`} type="file" accept="image/*" capture="environment" className="fo-sr-only" tabIndex={-1} aria-hidden="true"
        onChange={e => void pick(e.target.files?.[0])} />
      <button type="button" className="fo-kid-photo" disabled={state.kind === "reading"} aria-busy={state.kind === "reading"} onClick={() => file.current?.click()}>
        {state.kind === "reading" ? <Loader2 className="fo-spin" size={22} aria-hidden="true" /> : <Camera size={22} aria-hidden="true" />}
        <span><strong>{state.kind === "reading" ? "Ich lese dein Heft …" : "Hausaufgabenheft fotografieren"}</strong><small>Ich trage die Aufgaben für dich ein</small></span>
      </button>
      {state.kind === "error" && <p className="fo-status fo-status--warning" role="alert">{state.text}</p>}
      {state.kind === "review" && (
        <div className="fo-kid-review" role="region" aria-label="Gefundene Aufgaben">
          <h3>{state.items.length ? `Ich habe ${state.items.length === 1 ? "1 Aufgabe" : `${state.items.length} Aufgaben`} gefunden` : "Nichts gefunden"}</h3>
          {state.note && <p className="fo-live-small">{state.note}</p>}
          <ul>
            {state.items.map((it, k) => {
              const m = matchAt(state.items, k);
              return (
                <li key={k} data-keep={it.keep} data-match={m.kind}>
                  <input type="checkbox" checked={it.keep} aria-label={`„${it.title}“ übernehmen`} onChange={e => edit(k, { keep: e.target.checked })} />
                  <span>
                    <input value={it.title} maxLength={200} aria-label="Aufgabe" onChange={e => edit(k, { title: e.target.value })} />
                    {m.kind !== "exam" && (
                      <span className="fo-kid-review__type" role="group" aria-label={`„${it.title}“ eintragen als`}>
                        <button type="button" aria-pressed={!it.asEvent} onClick={() => edit(k, { asEvent: false })}>Aufgabe</button>
                        <button type="button" aria-pressed={it.asEvent} onClick={() => edit(k, { asEvent: true })}>Termin</button>
                      </span>
                    )}
                    {m.kind !== "exam" && <input type="date" value={it.dueOn ?? ""} aria-label={it.asEvent ? "An welchem Tag" : "Bis wann"} min={today()} required={it.asEvent} onChange={e => edit(k, { dueOn: e.target.value || null })} />}
                    {it.details !== undefined && it.details !== null && (
                      <textarea className="fo-kid-review__details" value={it.details} maxLength={2000} rows={Math.min(8, Math.max(2, Math.ceil(it.details.length / 40)))}
                        aria-label="Ganzer Text aus dem Heft" onChange={e => edit(k, { details: e.target.value })} />
                    )}
                    <small className="fo-kid-review__match">{it.asEvent && m.kind !== "exam" ? (it.dueOn ? `Kommt als Termin in deinen Kalender – Mama und Papa sehen ihn.` : "Termin: bitte den Tag wählen.") : m.kind === "exam" ? `Gehört zum ${m.subject}-Test am ${dayLabel(m.testDay)} – das Thema kommt in deinen Lernplan.`
                      : m.kind === "duplicate" ? `Steht schon da: „${m.title}“` : "Neu"}</small>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="fo-live-small">Prüf kurz, ob alles stimmt. Du kannst Text und Datum ändern.</p>
          <div className="fo-kid-review__actions">
            <button type="button" className="fo-button fo-button--secondary" onClick={() => setState({ kind: "idle" })}>Abbrechen</button>
            {state.items.some(i => i.keep) && <button type="button" className="fo-button fo-button--primary" disabled={saving} aria-busy={saving} onClick={() => void save()}>
              {state.items.filter(i => i.keep).length === 1 ? "1 Aufgabe eintragen" : `${state.items.filter(i => i.keep).length} Aufgaben eintragen`}
            </button>}
          </div>
        </div>
      )}
    </>
  );
}

const WHEN = [{ id: "today", label: "Heute", days: 0 }, { id: "tomorrow", label: "Morgen", days: 1 }, { id: "after", label: "Übermorgen", days: 2 }] as const;

/** The child enters a task itself: what, for whom (me or a parent), until when. Three taps and done. */
function KidAdd({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe)!;
  const adults = family.members.filter(m => m.role !== "child");
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [forId, setForId] = useState(me.personId);
  const [when, setWhen] = useState<string>("tomorrow");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const uid = useId();
  const day = when === "none" ? null : when === "pick" ? (date || null) : addDays(today(), WHEN.find(w => w.id === when)!.days);
  const problem = title.trim().length === 0 ? "Schreib kurz, was zu tun ist." : title.length > 200 ? "Bitte kürzer (bis 200 Zeichen)." : when === "pick" && !date ? "Bitte einen Tag wählen." : null;
  const [touched, setTouched] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault(); setTouched(true);
    if (problem || busy) return;
    setBusy(true); setMsg(null);
    void addTaskByChild(forId, title.trim(), day).then(r => {
      setBusy(false);
      if (!r.ok) { setMsg({ ok: false, text: r.message }); return; }
      if (forId !== me.personId) void notifyRequest(r.id);
      const who = forId === me.personId ? "Steht jetzt bei deinen Missionen." : `${family.members.find(m => m.personId === forId)?.name} sieht deine Bitte.`;
      setMsg({ ok: true, text: `Eingetragen! ${who}` });
      setTitle(""); setTouched(false); setOpen(false); announceChange();
    });
  };
  if (!open) {
    return (
      <>
        <div className="fo-kid-addrow">
          <PhotoTasks me={me.personId} onDone={text => setMsg({ ok: true, text })} />
          <button type="button" className="fo-kid-addbtn" onClick={() => { setOpen(true); setMsg(null); }}><Plus size={20} aria-hidden="true" />Selbst eintippen</button>
        </div>
        {msg && <p className={`fo-status ${msg.ok ? "fo-status--success" : "fo-status--warning"}`} role="status">{msg.text}</p>}
      </>
    );
  }
  return (
    <form className="fo-kid-add" onSubmit={submit} noValidate aria-labelledby={`${uid}-h`}>
      <div className="fo-kid-add__head">
        <h3 id={`${uid}-h`}>Neue Aufgabe</h3>
        <button type="button" className="fo-live-icon" aria-label="Schließen" onClick={() => setOpen(false)}><X size={18} aria-hidden="true" /></button>
      </div>
      <label htmlFor={`${uid}-t`}>Was ist zu tun?</label>
      <input id={`${uid}-t`} value={title} maxLength={200} autoFocus enterKeyHint="done" placeholder="z. B. Mathe Seite 34, Nr. 2"
        aria-invalid={touched && !!problem && title.trim().length === 0} onChange={e => setTitle(e.target.value)} />
      {adults.length > 0 && <fieldset>
        <legend>Für wen? <small className="fo-live-small">Tippe auf den Namen – er wird farbig.</small></legend>
        <div className="fo-live-segment">
          <label><input type="radio" name={`${uid}-for`} checked={forId === me.personId} onChange={() => setForId(me.personId)} /><span>Für mich</span></label>
          {adults.map(a => <label key={a.personId}><input type="radio" name={`${uid}-for`} checked={forId === a.personId} onChange={() => setForId(a.personId)} /><span>{a.name}</span></label>)}
        </div>
      </fieldset>}
      <fieldset>
        <legend>Bis wann?</legend>
        <div className="fo-live-segment fo-live-segment--wrap">
          {WHEN.map(w => <label key={w.id}><input type="radio" name={`${uid}-when`} checked={when === w.id} onChange={() => setWhen(w.id)} /><span>{w.label}</span></label>)}
          <label><input type="radio" name={`${uid}-when`} checked={when === "pick"} onChange={() => setWhen("pick")} /><span>Anderer Tag</span></label>
          <label><input type="radio" name={`${uid}-when`} checked={when === "none"} onChange={() => setWhen("none")} /><span>Egal</span></label>
        </div>
        {when === "pick" && <input type="date" aria-label="Tag wählen" value={date} min={today()} max={addDays(today(), 365)} onChange={e => setDate(e.target.value)} />}
      </fieldset>
      {touched && problem && <p className="fo-status fo-status--warning" role="alert">{problem}</p>}
      {msg && !msg.ok && <p className="fo-status fo-status--warning" role="alert">{msg.text}</p>}
      <button type="submit" className="fo-button fo-button--primary" disabled={busy} aria-busy={busy}>{forId === me.personId ? "Für mich eintragen" : `Bitte an ${adults.find(a => a.personId === forId)?.name ?? ""} schicken`}</button>
    </form>
  );
}

/** Own colour and world; saved for the child so every device looks the same. Display only. */

/** Own iPhone → no PIN; shared device → PIN. Switching to "own" needs the current PIN once (no sibling shortcut). */
function DeviceLock() {
  const own = useSyncExternalStore(subscribePin, isOwnDevice, () => false);
  const [asking, setAsking] = useState(false), [err, setErr] = useState<string | null>(null);
  if (asking) return <PinPad title="PIN zur Bestätigung" hint="Danach öffnet sich die App ohne PIN." error={err}
    onComplete={pin => void checkPin(pin).then(ok => { if (!ok) { setErr("Falsche PIN."); return; } setOwnDevice(true); setAsking(false); notifyPin(); })} />;
  return (
    <section aria-labelledby="dev-lock" className="fo-kid-plan">
      <p className="fo-kid-plan__head" id="dev-lock"><Lock size={18} aria-hidden="true" /><strong>{own ? "Öffnet ohne PIN" : "Öffnet mit PIN"}</strong></p>
      <p className="fo-live-small">{own ? "Dein iPhone schützt die App schon mit Face ID." : "Gut für Geräte, die sich Geschwister teilen."}</p>
      {own
        ? <button type="button" className="fo-button fo-button--secondary" onClick={() => { setOwnDevice(false); notifyPin(); }}>PIN einrichten (geteiltes Gerät)</button>
        : <>
            <button type="button" className="fo-button fo-button--secondary" onClick={() => { setErr(null); setAsking(true); }}>Ohne PIN öffnen (eigenes iPhone)</button>
            <button type="button" className="fo-button fo-button--secondary" onClick={() => { lockNow(); notifyPin(); }}><Lock size={16} aria-hidden="true" />Jetzt sperren</button>
          </>}
    </section>
  );
}

/**
 * Projekte: bigger things (Referat, Plakat, Lesetagebuch …) planned in small steps. Detected projects wait with a
 * "Schritte planen" button; the planner suggests steps and dates that the child edits (ideally with a parent).
 */
function ChildProjects({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe)!;
  const { loading, tasks } = useTasks();
  const day = today();
  const { planned, toPlan } = childProjects(tasks.filter(t => t.childId === me.personId), day);
  const [editing, setEditing] = useState<{ task: Task; kind: ProjectKind; steps: StepDraft[] } | null>(null);
  const [adding, setAdding] = useState(false);
  const plan = (task: Task, kind: ProjectKind, steps?: StepDraft[]) =>
    setEditing({ task, kind, steps: steps ?? suggestSteps(kind, day, task.dueOn) });
  if (editing) return <div className="fo-live"><ProjectPlanner {...editing} today={day} onDone={() => setEditing(null)} /></div>;
  return (
    <div className="fo-live">
      <header className="fo-coach-hero"><Art id="project-plan" size="hero" eager /><h1>Projekte</h1><p>Große Sachen in kleinen Schritten – rückwärts vom Abgabetag geplant, mit einem freien Tag davor.</p></header>
      {loading ? <Skeleton lines={3} label="Projekte werden geladen" /> : <>
        {toPlan.length > 0 && (
          <section aria-labelledby="proj-new">
            <SectionHeading id="proj-new" title="Noch zu planen" />
            <ul className="fo-kid-missions">
              {toPlan.map(({ project, kind }) => (
                <li key={project.id}>
                  <button type="button" onClick={() => plan(project, kind)}>
                    <Art id="school-project" size="thumb" />
                    <span><strong>{project.title}</strong><small>{KIND_LABEL[kind]} · {dueHint(project.dueOn, day)} · Schritte planen</small></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {planned.map(p => (
          <article key={p.project.id} className="fo-kid-plan" aria-label={`Projekt ${p.project.title}`}>
            <p className="fo-kid-plan__head"><Art id="school-project" size="thumb" /><strong>{p.project.title}</strong><span>{p.done} von {p.steps.length} ✓</span></p>
            <div className="fo-kid-progress" role="img" aria-label={`${p.done} von ${p.steps.length} Schritten geschafft`}>
              <span style={{ inlineSize: `${(p.done / p.steps.length) * 100}%` }} />
            </div>
            <p className="fo-live-small">{p.next ? <>Als Nächstes: <strong>{p.next.title}</strong> ({dueHint(p.next.dueOn, day)})</> : "Alle Schritte geschafft – jetzt nur noch abgeben! 🎉"}</p>
            <MissionList tasks={p.steps} today={day} />
            <button type="button" className="fo-button fo-button--secondary" onClick={() => plan(p.project, projectKind({ ...p.project, done: false }, "0000-01-01") ?? "projekt",
              p.steps.filter(s => !s.done).map(s => ({ title: s.title, dueOn: s.dueOn ?? day })))}>Schritte ändern</button>
          </article>
        ))}
        {!planned.length && !toPlan.length && <EmptyState title="Gerade kein Projekt.">Wenn ein Referat, Plakat oder Lesetagebuch ansteht, erscheint es hier – oder du trägst es selbst ein.</EmptyState>}
        {adding ? <NewProject me={me.personId} onCreated={t => { setAdding(false); plan(t, projectKind(t, day) ?? "projekt"); }} onCancel={() => setAdding(false)} />
          : <button type="button" className="fo-kid-addbtn" onClick={() => setAdding(true)}><Plus size={20} aria-hidden="true" />Neues Projekt</button>}
      </>}
    </div>
  );
}

function NewProject({ me, onCreated, onCancel }: { me: string; onCreated: (t: Task) => void; onCancel: () => void }) {
  const uid = useId();
  const [title, setTitle] = useState(""), [date, setDate] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date) { setErr("Bitte sag, worum es geht und bis wann es fertig sein muss."); return; }
    setBusy(true);
    void addTaskByChild(me, title.trim(), date).then(r => {
      setBusy(false);
      if (!r.ok) { setErr(r.message); return; }
      announceChange();
      onCreated({ id: r.id, childId: me, title: title.trim(), dueOn: date, done: false, seriesId: null, recurrence: null, createdBy: me, byChild: true, planEventId: null, subject: null, parentTaskId: null, source: "child", kind: null, doneAt: null, details: null });
    });
  };
  return (
    <form className="fo-kid-add" onSubmit={submit} noValidate aria-labelledby={`${uid}-h`}>
      <div className="fo-kid-add__head">
        <h3 id={`${uid}-h`}>Neues Projekt</h3>
        <button type="button" className="fo-live-icon" aria-label="Schließen" onClick={onCancel}><X size={18} aria-hidden="true" /></button>
      </div>
      <label htmlFor={`${uid}-t`}>Worum geht es?</label>
      <input id={`${uid}-t`} value={title} maxLength={200} autoFocus placeholder="z. B. Referat über die Römer" onChange={e => setTitle(e.target.value)} />
      <label htmlFor={`${uid}-d`}>Bis wann muss es fertig sein?</label>
      <input id={`${uid}-d`} type="date" value={date} min={addDays(today(), 1)} max={addDays(today(), 365)} onChange={e => setDate(e.target.value)} />
      {err && <p className="fo-status fo-status--warning" role="alert">{err}</p>}
      <button type="submit" className="fo-button fo-button--primary" disabled={busy} aria-busy={busy}>Weiter zu den Schritten</button>
    </form>
  );
}

/** Edit the suggested steps: rename, move a date, remove, add. Dates must stay before the deadline. */
function ProjectPlanner({ task, kind, steps: initial, today: day, onDone }: { task: Task; kind: ProjectKind; steps: StepDraft[]; today: string; onDone: () => void }) {
  const uid = useId();
  const [steps, setSteps] = useState(initial);
  const [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const last = task.dueOn ?? addDays(day, 366);
  const set = (i: number, patch: Partial<StepDraft>) => setSteps(s => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const save = (e: FormEvent) => {
    e.preventDefault();
    const clean = steps.map(s => ({ ...s, title: s.title.trim() })).filter(s => s.title);
    if (!clean.length) { setErr("Mindestens ein Schritt, bitte."); return; }
    if (clean.some(s => !s.dueOn || s.dueOn < day || s.dueOn > last)) { setErr(`Jeder Schritt braucht einen Tag zwischen heute und ${dayLabel(last)}.`); return; }
    setBusy(true);
    void planProject(task.id, clean).then(r => { setBusy(false); if (!r.ok) { setErr(r.message); return; } announceChange(); onDone(); });
  };
  return (
    <form className="fo-kid-add" onSubmit={save} noValidate aria-labelledby={`${uid}-h`}>
      <div className="fo-kid-add__head">
        <h3 id={`${uid}-h`}>{KIND_LABEL[kind]}: Schritte planen</h3>
        <button type="button" className="fo-live-icon" aria-label="Abbrechen" onClick={onDone}><X size={18} aria-hidden="true" /></button>
      </div>
      <p className="fo-live-small"><strong>{task.title}</strong>{task.dueOn && <> · fertig bis {dayLabel(task.dueOn)}</>}. Mein Vorschlag – ändere ihn ruhig, am besten zusammen mit Mama oder Papa.</p>
      <ol className="fo-kid-steps">
        {steps.map((s, i) => (
          <li key={i}>
            <input aria-label={`Schritt ${i + 1}`} value={s.title} maxLength={120} onChange={e => set(i, { title: e.target.value })} />
            <input type="date" aria-label={`Tag für Schritt ${i + 1}`} value={s.dueOn} min={day} max={last} onChange={e => set(i, { dueOn: e.target.value })} />
            <button type="button" className="fo-live-icon" aria-label={`Schritt ${i + 1} entfernen`} onClick={() => setSteps(x => x.filter((_, j) => j !== i))}><Trash2 size={16} aria-hidden="true" /></button>
          </li>
        ))}
      </ol>
      {steps.length < 8 && <button type="button" className="fo-kid-addbtn" onClick={() => setSteps(x => [...x, { title: "", dueOn: x.at(-1)?.dueOn ?? day }])}><Plus size={18} aria-hidden="true" />Schritt hinzufügen</button>}
      {err && <p className="fo-status fo-status--warning" role="alert">{err}</p>}
      <button type="submit" className="fo-button fo-button--primary" disabled={busy} aria-busy={busy}>Plan speichern</button>
    </form>
  );
}

function ChildProfile({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe)!;
  const viewOnly = !!useViewAs();
  const { colors } = useTaktColors(family.members);
  const { setLook } = usePrefs();
  const { world } = useContext(WorldCtx);
  // Koralle/Flieder also tint the app (look); violet and tangerine keep the default look.
  const tint = (c: PersonColor) => { const l: Look | null = c === "coral" ? "sunset" : c === "lilac" ? "explorer" : null; if (l) { setLook(l); void savePersonLook(me.personId, l, world); } };
  return (
    <div className="fo-live">
      <header className="fo-kid-profile__head">
        {/* eslint-disable-next-line @next/next/no-img-element -- own shape of the icon */}
        <img src={taktLayerUrl(colors[me.personId] ?? "coral")} alt="" width={72} height={72} />
        <span><h1>{me.name}</h1><p>Familie {family.familyName}</p></span>
      </header>
      <section className="fo-kid-plan" aria-labelledby="kp-color">
        <h2 id="kp-color" className="fo-kid-plan__head">Meine Farbe im Familien-Takt</h2>
        <TaktColorPicker family={family} personId={me.personId} editable={!viewOnly} onPicked={tint} />
      </section>
      {!viewOnly && <div className="fo-settings">
        <details className="fo-settings__group">
          <summary><span className="fo-settings__icon"><Bell size={20} aria-hidden="true" /></span>
            <span className="fo-settings__text"><strong>Mitteilungen</strong><small>Erinnerungen und Timer-Alarm</small></span><ChevronRight className="fo-settings__chev" size={18} aria-hidden="true" /></summary>
          <div className="fo-settings__body"><PushSettings child /></div>
        </details>
        <details className="fo-settings__group">
          <summary><span className="fo-settings__icon"><Lock size={20} aria-hidden="true" /></span>
            <span className="fo-settings__text"><strong>Dieses Gerät</strong><small>Mit oder ohne PIN öffnen</small></span><ChevronRight className="fo-settings__chev" size={18} aria-hidden="true" /></summary>
          <div className="fo-settings__body"><DeviceLock /></div>
        </details>
        <details className="fo-settings__group">
          <summary><span className="fo-settings__icon"><Eye size={20} aria-hidden="true" /></span>
            <span className="fo-settings__text"><strong>Was sehen Mama und Papa?</strong><small>Kurz erklärt</small></span><ChevronRight className="fo-settings__chev" size={18} aria-hidden="true" /></summary>
          <div className="fo-settings__body"><p className="fo-live-small">Welche Aufgaben du geschafft hast und was du selbst eingetragen hast. Deine Gedanken im Gefühlsbarometer nur, wenn du sie teilst.</p></div>
        </details>
      </div>}
      <Link className="fo-live-link" href="/explore">Zurück zu meinem Tag</Link>
    </div>
  );
}
