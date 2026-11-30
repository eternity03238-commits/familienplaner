"use client";
/**
 * The child's real view on a paired device: own day, family events, tasks as missions to tick off.
 * Guarded by the device PIN (a convenience lock, ADR-0007). Reads only through RLS as the child.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CheckCircle2, Circle, Lock, MapPin, Sparkles } from "lucide-react";
import { useCallback, useState, useSyncExternalStore } from "react";
import { SceneHero } from "../art/SceneHero.tsx";
import { EmptyState, Skeleton } from "../EmptyState.tsx";
import { SectionHeading } from "../ui.tsx";
import { berlinDate, byDay, dayLabel, timeOf, useEvents, type CalEvent } from "../../lib/live/google-client.ts";
import { announceChange, setTaskDone, useTasks, type Task } from "../../lib/live/entries.ts";
import { checkPin, hasPin, isUnlocked, lockNow, setPin } from "../../lib/live/pin.ts";
import type { LiveFamily } from "../../lib/live/session.ts";
import { PinPad } from "./PinPad.tsx";

const PIN_EVENT = "familyos:pin";
const subscribePin = (fn: () => void) => { window.addEventListener(PIN_EVENT, fn); return () => window.removeEventListener(PIN_EVENT, fn); };
const pinState = () => (!hasPin() ? "none" : isUnlocked() ? "open" : "locked");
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
      <p className="fo-live-small">PIN vergessen? Mama oder Papa können das Gerät abmelden und neu verbinden.</p>
    </div>
  );
}

function ChildViews({ family }: { family: LiveFamily }) {
  const path = usePathname().replace(/\/$/, "");
  if (path.endsWith("/kalender")) return <ChildCalendar />;
  if (path.endsWith("/missionen")) return <ChildMissions />;
  if (path.endsWith("/projekt")) return <div className="fo-live"><EmptyState title="Projekte kommen bald.">Hier planst du bald größere Sachen, zum Beispiel ein Referat, Schritt für Schritt.</EmptyState></div>;
  if (path.endsWith("/profil")) return <ChildProfile family={family} />;
  return <ChildToday family={family} />;
}

const today = () => berlinDate(new Date());
const rangeFor = (days: number) => {
  const d = today();
  return { day: d, from: new Date(Date.parse(`${d}T00:00:00Z`) - 2 * 3600e3).toISOString(), to: new Date(Date.parse(`${d}T00:00:00Z`) + days * 86_400_000).toISOString() };
};

function ChildToday({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe)!;
  const [range] = useState(() => rangeFor(1));
  const ev = useEvents(range.from, range.to);
  const { loading, tasks } = useTasks();
  const evening = Number(new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "numeric", hourCycle: "h23" }).format(new Date())) >= 18;
  const todays = byDay(ev.events, range.day, 1)[0].events;
  const missions = tasks.filter(t => !t.dueOn || t.dueOn <= addDays(range.day, 1) || t.done && t.dueOn === range.day);
  return (
    <div className="fo-live">
      <section className={`fo-hero fo-hero--${evening ? "night" : "dusk"} fo-art-enabled`} aria-labelledby="kid-hello">
        <SceneHero scene="observatory" time={evening ? "night" : "dusk"} eager toggleable />
        <p className="fo-eyebrow">{dayLabel(range.day)}</p>
        <h1 id="kid-hello">Hallo {me.name}!</h1>
      </section>
      <section aria-labelledby="kid-missions">
        <SectionHeading id="kid-missions" title="Deine Missionen" />
        {loading ? <Skeleton lines={2} label="Missionen werden geladen" /> : <Missions tasks={missions} empty="Heute keine Missionen. Genieß den Tag!" />}
      </section>
      <section aria-labelledby="kid-today">
        <SectionHeading id="kid-today" title="Heute" />
        {ev.loading ? <Skeleton lines={2} label="Termine werden geladen" /> : todays.length ? <Events events={todays} /> : <p className="fo-live-small">Heute keine Termine.</p>}
      </section>
    </div>
  );
}
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function Missions({ tasks, empty }: { tasks: Task[]; empty: string }) {
  const [party, setParty] = useState<string | null>(null);
  const done = tasks.filter(t => t.done).length;
  if (tasks.length === 0) return <p className="fo-live-small">{empty}</p>;
  const toggle = (t: Task) => void setTaskDone(t.id, !t.done).then(r => {
    if (r.ok) { if (!t.done) { setParty(t.id); setTimeout(() => setParty(null), 1400); } announceChange(); }
  });
  return (
    <>
      <div className="fo-kid-progress" role="img" aria-label={`${done} von ${tasks.length} Missionen geschafft`}>
        <span style={{ inlineSize: `${(done / tasks.length) * 100}%` }} />
      </div>
      <p className="fo-live-small">{done === tasks.length ? "Alle Missionen geschafft! 🌟" : `${done} von ${tasks.length} geschafft`}</p>
      <ul className="fo-kid-missions">
        {tasks.map(t => (
          <li key={t.id} data-done={t.done} data-party={party === t.id}>
            <button type="button" onClick={() => toggle(t)} aria-pressed={t.done}>
              {t.done ? <CheckCircle2 size={28} aria-hidden="true" /> : <Circle size={28} aria-hidden="true" />}
              <span><strong>{t.title}</strong><small>{t.done ? "Geschafft!" : t.dueOn ? `bis ${dayLabel(t.dueOn)}` : "ohne Frist"}</small></span>
              {party === t.id && <Sparkles className="fo-kid-sparkle" size={24} aria-hidden="true" />}
            </button>
          </li>
        ))}
      </ul>
    </>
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

function ChildMissions() {
  const { loading, tasks } = useTasks();
  const sorted = [...tasks].sort((a, b) => Number(a.done) - Number(b.done) || (a.dueOn ?? "9").localeCompare(b.dueOn ?? "9"));
  return (
    <div className="fo-live">
      <header className="fo-viewhead"><h1>Alle Missionen</h1></header>
      {loading ? <Skeleton lines={3} label="Missionen werden geladen" /> : <Missions tasks={sorted} empty="Noch keine Missionen." />}
    </div>
  );
}

function ChildProfile({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe)!;
  return (
    <div className="fo-live">
      <header className="fo-viewhead"><h1>{me.name}</h1><p>{family.familyName}</p></header>
      <button type="button" className="fo-button fo-button--secondary" onClick={() => { lockNow(); notifyPin(); }}><Lock size={16} aria-hidden="true" />Jetzt sperren</button>
      <p className="fo-live-small">Mama oder Papa sehen in ihrer App, welche Missionen du geschafft hast.</p>
      <Link className="fo-live-link" href="/explore">Zurück zu meinem Tag</Link>
    </div>
  );
}
