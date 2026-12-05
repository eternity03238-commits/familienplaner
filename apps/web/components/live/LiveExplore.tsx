"use client";
/**
 * The child's real view on a paired device: own day, family events, tasks as missions to tick off.
 * Guarded by the device PIN (a convenience lock, ADR-0007). Reads only through RLS as the child.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Camera, Pause, Play, Timer as TimerIcon, CheckCircle2, Circle, Loader2, Lock, MapPin, Plus, Rocket, Send, Sparkles, Trash2, X } from "lucide-react";
import { useCallback, useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { readHomeworkPhoto, type Proposal } from "../../lib/live/homework-client.ts";
import { notifyRequest } from "../../lib/live/push-client.ts";
import { isSchool, planKidDay, stepLabel, studyPlans } from "../../lib/live/kid-plan.ts";
import { childProjects, KIND_LABEL, projectKind, suggestSteps, type ProjectKind, type StepDraft } from "../../lib/live/projects.ts";
import { PushSettings } from "./PushSettings.tsx";
import { SwitchToParent } from "./SwitchToParent.tsx";
import { SceneHero } from "../art/SceneHero.tsx";
import { EmptyState, Skeleton } from "../EmptyState.tsx";
import { SectionHeading } from "../ui.tsx";
import { berlinDate, byDay, dayLabel, timeOf, useEvents, type CalEvent } from "../../lib/live/google-client.ts";
import { addTaskByChild, announceChange, deleteTask, planProject, setTaskDone, useTasks, type Task } from "../../lib/live/entries.ts";
import { checkPin, hasPin, isOwnDevice, isUnlocked, lockNow, setOwnDevice, setPin } from "../../lib/live/pin.ts";
import type { LiveFamily } from "../../lib/live/session.ts";
import { PinPad } from "./PinPad.tsx";
import { addMinutes, chime, formatLeft, pauseTimer, resumeTimer, startTimer, stopTimer, suggestMinutes, useTimer } from "../../lib/live/timer.ts";
import { createContext, useContext, useEffect } from "react";
import { savePersonLook, usePersonLook, type World } from "../../lib/live/look-client.ts";
import { LOOKS, usePrefs, type Look } from "../Prefs.tsx";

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

const WorldCtx = createContext<{ world: World; setWorld: (w: World) => void }>({ world: "observatory", setWorld: () => {} });

function ChildViews({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe)!;
  const look = usePersonLook(me.personId);
  return <WorldCtx.Provider value={look}><TimerBar /><ChildView family={family} /></WorldCtx.Provider>;
}

function ChildView({ family }: { family: LiveFamily }) {
  const path = usePathname().replace(/\/$/, "");
  if (path.endsWith("/kalender")) return <ChildCalendar />;
  if (path.endsWith("/missionen")) return <ChildMissions family={family} />;
  if (path.endsWith("/schule")) return <ChildSchool family={family} />;
  if (path.endsWith("/projekt")) return <ChildProjects family={family} />;
  if (path.endsWith("/profil")) return <ChildProfile family={family} />;
  return <ChildToday family={family} />;
}

const today = () => berlinDate(new Date());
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
  const [range] = useState(() => rangeFor(1));
  const ev = useEvents(range.from, range.to);
  const { loading, tasks } = useTasks();
  const evening = Number(new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "numeric", hourCycle: "h23" }).format(new Date())) >= 18;
  const { world } = useContext(WorldCtx);
  const todays = byDay(ev.events, range.day, 1)[0].events;
  const mine = tasks.filter(t => t.childId === me.personId);
  const plan = planKidDay(mine, range.day);
  const school = plan.today.filter(isSchool), missions = plan.today.filter(t => !isSchool(t));
  const plans = studyPlans(mine, range.day);
  const unplanned = childProjects(mine, range.day).toPlan[0];
  const asks = tasks.filter(t => t.childId !== me.personId && t.createdBy === me.personId);
  return (
    <div className="fo-live">
      <section className={`fo-hero fo-hero--${evening ? "night" : "dusk"} fo-art-enabled`} aria-labelledby="kid-hello">
        <SceneHero scene={world} time={evening ? "night" : "dusk"} eager toggleable={world === "observatory"} />
        <p className="fo-eyebrow">{dayLabel(range.day)}</p>
        <h1 id="kid-hello">Hallo {me.name}!</h1>
        {!ev.loading && todays.length > 0 && <p className="fo-kid-herotimes">{todays.slice(0, 3).map(e => `${e.allDay ? "" : `${timeOf(e.startsAt!)} `}${e.title}`).join(" · ")}</p>}
      </section>
      <KidAdd family={family} />
      <section aria-labelledby="kid-missions">
        <SectionHeading id="kid-missions" title="Heute zu tun" />
        {loading ? <Skeleton lines={2} label="Aufgaben werden geladen" /> : <>
          {plan.total > 0 && <Progress done={plan.doneCount} total={plan.total} />}
          {plan.allDone
            ? <p className="fo-kid-cheer">{plan.total > 0 ? "Alles für heute geschafft! 🌟" : "Für heute steht nichts an. 🌟"}</p>
            : <>
                {school.length > 0 && <><h3 className="fo-live-subhead">📚 Schule</h3><MissionList tasks={school} today={range.day} /></>}
                {missions.length > 0 && <><h3 className="fo-live-subhead">⭐ Missionen</h3><MissionList tasks={missions} today={range.day} /></>}
              </>}
        </>}
      </section>
      {!loading && (plans.length > 0 || unplanned) && (
        <section aria-labelledby="kid-soon">
          <SectionHeading id="kid-soon" title="Kommt bald" />
          {plans.map(p => <StudyPlanCard key={p.eventId} plan={p} today={range.day} />)}
          {unplanned && <Link className="fo-kid-projectlink" href="/explore/projekt"><Rocket size={20} aria-hidden="true" />
            <span><strong>{KIND_LABEL[unplanned.kind]} erkannt: {unplanned.project.title}</strong><small>{dueHint(unplanned.project.dueOn, range.day)} · Jetzt in kleine Schritte aufteilen</small></span></Link>}
        </section>
      )}
      {!loading && plan.allDone && (
        <section aria-labelledby="kid-ahead" className="fo-kid-ahead">
          <SectionHeading id="kid-ahead" title="Wenn du Lust hast" />
          {plan.ahead.length > 0
            ? <><p className="fo-live-small">Das kannst du schon für die nächsten Tage erledigen:</p><MissionList tasks={plan.ahead} today={range.day} /></>
            : <p className="fo-live-small">Für die nächsten Tage ist auch schon alles erledigt.</p>}
          <Link className="fo-kid-projectlink" href="/explore/projekt"><Rocket size={20} aria-hidden="true" /><span><strong>An einem Projekt weiterarbeiten</strong><small>Referat, Lesetagebuch oder Plakat – Schritt für Schritt</small></span></Link>
        </section>
      )}
      {!loading && plan.done.length > 0 && <DoneDrawer tasks={plan.done} />}
      {asks.length > 0 && <Requests tasks={asks} family={family} />}
    </div>
  );
}

/** Schule: open homework by day, learning plans, projects (A2). */
function ChildSchool({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe)!;
  const { loading, tasks } = useTasks();
  const day = today();
  const mine = tasks.filter(t => t.childId === me.personId);
  const open = mine.filter(t => !t.done && isSchool(t) && !t.planEventId && !t.parentTaskId).sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999"));
  const plans = studyPlans(mine, day), proj = childProjects(mine, day);
  return (
    <div className="fo-live">
      <header className="fo-viewhead"><h1>Schule</h1><p>Hausaufgaben, Lernpläne und Projekte.</p></header>
      {loading ? <Skeleton lines={3} label="Schule wird geladen" /> : <>
        <section aria-labelledby="school-hw">
          <SectionHeading id="school-hw" title="Hausaufgaben" />
          {open.length ? <MissionList tasks={open} today={day} /> : <p className="fo-kid-cheer">Keine offenen Hausaufgaben. 🌟</p>}
        </section>
        {plans.length > 0 && <section aria-labelledby="school-plans"><SectionHeading id="school-plans" title="Lernpläne" />
          {plans.map(p => <StudyPlanCard key={p.eventId} plan={p} today={day} />)}</section>}
        <Link className="fo-kid-projectlink" href="/explore/projekt"><Rocket size={20} aria-hidden="true" />
          <span><strong>Projekte</strong><small>{proj.planned.length ? `${proj.planned.length} geplant` : "Keins geplant"}{proj.toPlan.length ? ` · ${proj.toPlan.length} zu planen` : ""}</small></span></Link>
      </>}
    </div>
  );
}

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function Progress({ done, total }: { done: number; total: number }) {
  return (
    <>
      <div className="fo-kid-progress" role="img" aria-label={`${done} von ${total} Missionen geschafft`}>
        <span style={{ inlineSize: `${(done / total) * 100}%` }} />
      </div>
      {done < total && <p className="fo-live-small">{`${done} von ${total} geschafft`}</p>}
    </>
  );
}

/** Open missions; ticking one off lets it fly into "Erledigt" after a short sparkle. */
function MissionList({ tasks, today }: { tasks: Task[]; today: string }) {
  const [party, setParty] = useState<string | null>(null);
  const toggle = (t: Task) => {
    setParty(t.id);
    void setTaskDone(t.id, !t.done).then(r => { setTimeout(() => { setParty(null); if (r.ok) announceChange(); }, r.ok && !t.done ? 700 : 0); });
  };
  return (
    <ul className="fo-kid-missions">
      {tasks.map(t => (
        <li key={t.id} data-done={t.done || party === t.id} data-party={party === t.id} className="fo-kid-mission">
          <button type="button" onClick={() => toggle(t)} aria-pressed={t.done}>
            {t.done || party === t.id ? <CheckCircle2 size={28} aria-hidden="true" /> : <Circle size={28} aria-hidden="true" />}
            <span><strong>{t.title}</strong><small>{t.done ? "Geschafft!" : dueHint(t.dueOn, today)}</small></span>
            {party === t.id && <Sparkles className="fo-kid-sparkle" size={24} aria-hidden="true" />}
          </button>
          {!t.done && party !== t.id && <TimerStart task={t} />}
        </li>
      ))}
    </ul>
  );
}
function dueHint(dueOn: string | null, today: string): string {
  if (!dueOn) return "wenn du Zeit hast";
  if (dueOn < today) return `war bis ${dayLabel(dueOn)} fällig`;
  if (dueOn === today) return "heute";
  if (dueOn === addDays(today, 1)) return "bis morgen";
  return `bis ${dayLabel(dueOn)}`;
}

/** One class test: progress over its study steps, the next step up front, all steps foldable to tick off early. */
function StudyPlanCard({ plan, today }: { plan: ReturnType<typeof studyPlans<Task>>[number]; today: string }) {
  const total = plan.steps.length, left = plan.testDay === today ? "heute" : plan.testDay === addDays(today, 1) ? "morgen" : `am ${dayLabel(plan.testDay)}`;
  return (
    <article className="fo-kid-plan" aria-label={`Lernplan ${plan.subject}`}>
      <p className="fo-kid-plan__head"><BookOpen size={20} aria-hidden="true" /><strong>{plan.subject}-Arbeit {left}</strong><span>{plan.done} von {total} ✓</span></p>
      <div className="fo-kid-progress" role="img" aria-label={`${plan.done} von ${total} Lernschritten geschafft`}>
        <span style={{ inlineSize: `${(plan.done / total) * 100}%` }} />
      </div>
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

/** Finished missions, folded away; tapping one un-ticks it (mistakes happen). */
function DoneDrawer({ tasks }: { tasks: Task[] }) {
  return (
    <details className="fo-kid-done">
      <summary><CheckCircle2 size={18} aria-hidden="true" />Erledigt ({tasks.length})</summary>
      <ul>
        {tasks.map(t => (
          <li key={t.id}>
            <button type="button" onClick={() => void setTaskDone(t.id, false).then(r => { if (r.ok) announceChange(); })} aria-label={`„${t.title}“ wieder öffnen`}>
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
  const { loading, tasks } = useTasks();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
  const mine = tasks.filter(t => t.childId === me.personId);
  const open = mine.filter(t => !t.done && !isSchool(t)).sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999"));
  const done = planKidDay(mine, today).done.filter(t => !isSchool(t));
  const asks = tasks.filter(t => t.childId !== me.personId && t.createdBy === me.personId);
  return (
    <div className="fo-live">
      <header className="fo-viewhead"><h1>Missionen</h1><p>Routinen und Extras – Schulsachen findest du unter Schule.</p></header>
      <KidAdd family={family} />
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
  const uid = useId();
  const [state, setState] = useState<{ kind: "idle" } | { kind: "reading" } | { kind: "review"; items: (Proposal & { keep: boolean })[]; note: string | null } | { kind: "error"; text: string }>({ kind: "idle" });
  const [saving, setSaving] = useState(false);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setState({ kind: "reading" });
    const r = await readHomeworkPhoto(f);
    if (file.current) file.current.value = "";
    if (!r.ok) { setState({ kind: "error", text: r.message }); return; }
    setState({ kind: "review", items: r.proposals.map(p => ({ ...p, keep: true })), note: r.note });
  };
  const save = async () => {
    if (state.kind !== "review" || saving) return;
    const chosen = state.items.filter(i => i.keep && i.title.trim());
    setSaving(true);
    let ok = 0, failed: string | null = null;
    for (const i of chosen) { const r = await addTaskByChild(me, i.title.trim(), i.dueOn); if (r.ok) ok++; else failed ??= r.message; }
    setSaving(false); announceChange();
    if (failed) { setState({ kind: "error", text: `${ok} eingetragen. ${failed}` }); return; }
    setState({ kind: "idle" });
    onDone(ok === 1 ? "1 Mission eingetragen! 📸" : `${ok} Missionen eingetragen! 📸`);
  };
  const edit = (k: number, patch: Partial<Proposal & { keep: boolean }>) =>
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
            {state.items.map((it, k) => (
              <li key={k} data-keep={it.keep}>
                <input type="checkbox" checked={it.keep} aria-label={`„${it.title}“ übernehmen`} onChange={e => edit(k, { keep: e.target.checked })} />
                <span>
                  <input value={it.title} maxLength={200} aria-label="Aufgabe" onChange={e => edit(k, { title: e.target.value })} />
                  <input type="date" value={it.dueOn ?? ""} aria-label="Bis wann" min={today()} onChange={e => edit(k, { dueOn: e.target.value || null })} />
                </span>
              </li>
            ))}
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
        <legend>Für wen?</legend>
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
      <button type="submit" className="fo-button fo-button--primary" disabled={busy} aria-busy={busy}>{forId === me.personId ? "Eintragen" : "Bitte schicken"}</button>
    </form>
  );
}

/** ⏱ next to a mission: pick minutes, then the bar on top counts down. */
function TimerStart({ task }: { task: Task }) {
  const [open, setOpen] = useState(false);
  const { timer } = useTimer();
  if (!open) return <button type="button" className="fo-kid-timerbtn" aria-label={`Timer für „${task.title}“`} onClick={() => setOpen(true)}><TimerIcon size={22} aria-hidden="true" /></button>;
  const pick = suggestMinutes(task.title);
  return (
    <div className="fo-kid-timerpick" role="group" aria-label="Wie lange?">
      {[5, 10, 15, 20, 30].map(m => (
        <button key={m} type="button" data-suggested={m === pick} onClick={() => { startTimer(task.id, task.title, m); setOpen(false); }}>{m} Min</button>
      ))}
      <button type="button" className="fo-live-icon" aria-label="Kein Timer" onClick={() => setOpen(false)}><X size={16} aria-hidden="true" /></button>
      {timer && timer.taskId !== task.id && <small>Der Timer für „{timer.title}“ wird ersetzt.</small>}
    </div>
  );
}

/** Running timer on every child page: ring-free bar with time left, pause, stop; at the end: chime + "Geschafft?". */
function TimerBar() {
  const { timer, left } = useTimer();
  const over = !!timer && left === 0;
  const rang = useRef<string | null>(null);
  const key = timer ? `${timer.taskId}:${timer.minutes}` : null;
  useEffect(() => { if (over && key && rang.current !== key) { chime(); rang.current = key; } }, [over, key]);
  if (!timer) return null;
  const total = timer.minutes * 60_000, paused = timer.pausedLeftMs !== null;
  return (
    <section className="fo-kid-timer" data-over={over} aria-live="polite" aria-label="Timer">
      <div className="fo-kid-timer__row">
        <TimerIcon size={20} aria-hidden="true" />
        <span className="fo-kid-timer__title"><strong>{over ? "Zeit um!" : formatLeft(left)}</strong><small>{timer.title}</small></span>
        {!over && <button type="button" className="fo-live-icon" aria-label={paused ? "Weiter" : "Pause"} onClick={() => (paused ? resumeTimer(timer) : pauseTimer(timer))}>
          {paused ? <Play size={18} aria-hidden="true" /> : <Pause size={18} aria-hidden="true" />}</button>}
        <button type="button" className="fo-live-icon" aria-label="Timer beenden" onClick={stopTimer}><X size={18} aria-hidden="true" /></button>
      </div>
      {!over && <div className="fo-kid-progress" role="img" aria-label={`${formatLeft(left)} übrig`}><span style={{ inlineSize: `${((total - left) / total) * 100}%` }} /></div>}
      {over && <div className="fo-kid-timer__row">
        <button type="button" className="fo-button fo-button--primary" onClick={() => void setTaskDone(timer.taskId, true).then(r => { stopTimer(); if (r.ok) announceChange(); })}>Geschafft – abhaken</button>
        <button type="button" className="fo-button fo-button--secondary" onClick={() => addMinutes(timer, 5)}>5 Min mehr</button>
      </div>}
    </section>
  );
}

const LOOK_LABEL: Record<Look, string> = { explorer: "Lila", tech: "Blau", forest: "Grün", sunset: "Orange" };
/** Own colour and world; saved for the child so every device looks the same. Display only. */
function LookPicker({ personId }: { personId: string }) {
  const { look, setLook } = usePrefs();
  const { world, setWorld } = useContext(WorldCtx);
  const [saved, setSaved] = useState<boolean | null>(null);
  const save = (l: Look, w: World) => { setLook(l); setWorld(w); void savePersonLook(personId, l, w).then(setSaved); };
  return (
    <section aria-labelledby="look-h" className="fo-kid-plan">
      <p className="fo-kid-plan__head" id="look-h"><Sparkles size={18} aria-hidden="true" /><strong>Dein Design</strong></p>
      <fieldset className="fo-kid-look">
        <legend>Deine Farbe</legend>
        {LOOKS.map(l => <label key={l} data-fo-look={l}><input type="radio" name="look" checked={look === l} onChange={() => save(l, world)} /><span className="fo-kid-swatch" aria-hidden="true" />{LOOK_LABEL[l]}</label>)}
      </fieldset>
      <fieldset className="fo-kid-look">
        <legend>Deine Welt</legend>
        <label><input type="radio" name="world" checked={world === "observatory"} onChange={() => save(look, "observatory")} />🔭 Sternwarte</label>
        <label><input type="radio" name="world" checked={world === "volcano"} onChange={() => save(look, "volcano")} />🌋 Expedition</label>
      </fieldset>
      {saved === false && <p className="fo-status fo-status--warning" role="alert">Konnte nicht gespeichert werden – auf diesem Gerät ist es trotzdem eingestellt.</p>}
    </section>
  );
}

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
      <header className="fo-viewhead"><h1>Projekte</h1><p>Große Sachen in kleinen Schritten.</p></header>
      {loading ? <Skeleton lines={3} label="Projekte werden geladen" /> : <>
        {toPlan.length > 0 && (
          <section aria-labelledby="proj-new">
            <SectionHeading id="proj-new" title="Noch zu planen" />
            <ul className="fo-kid-missions">
              {toPlan.map(({ project, kind }) => (
                <li key={project.id}>
                  <button type="button" onClick={() => plan(project, kind)}>
                    <Rocket size={26} aria-hidden="true" />
                    <span><strong>{project.title}</strong><small>{KIND_LABEL[kind]} · {dueHint(project.dueOn, day)} · Schritte planen</small></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {planned.map(p => (
          <article key={p.project.id} className="fo-kid-plan" aria-label={`Projekt ${p.project.title}`}>
            <p className="fo-kid-plan__head"><Rocket size={20} aria-hidden="true" /><strong>{p.project.title}</strong><span>{p.done} von {p.steps.length} ✓</span></p>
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
      onCreated({ id: r.id, childId: me, title: title.trim(), dueOn: date, done: false, seriesId: null, recurrence: null, createdBy: me, byChild: true, planEventId: null, subject: null, parentTaskId: null, source: "child" });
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
  return (
    <div className="fo-live">
      <header className="fo-viewhead"><h1>{me.name}</h1><p>{family.familyName}</p></header>
      <PushSettings child />
      <LookPicker personId={me.personId} />
      <DeviceLock />
      <p className="fo-live-small">Mama oder Papa sehen in ihrer App, welche Missionen du geschafft hast und was du selbst eingetragen hast.</p>
      <Link className="fo-live-link" href="/explore">Zurück zu meinem Tag</Link>
    </div>
  );
}
