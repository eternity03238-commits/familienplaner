"use client";
/**
 * Parent views with the family's real data (live mode). Shown instead of the demo screens once signed in.
 * Only what exists is shown; empty areas say what to do next. Nothing claims a connection that does not exist.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Check, Copy, Share2, CalendarPlus, LogOut, MapPin, Plug, RefreshCw, Repeat2, Smartphone, Trash2, Unplug, UserPlus, Users, X } from "lucide-react";
import { QuickAdd } from "./QuickAdd.tsx";
import { DeviceTickets } from "./DeviceTickets.tsx";
import { ChildShares } from "./ChildShares.tsx";
import { EditEventButton, EditTaskButton } from "./EditEntry.tsx";
import { disconnectBeste, startBeste, syncBesteNow, useAutoBesteSync, useBesteConnections } from "../../lib/live/beste-client.ts";
import { PushSettings } from "./PushSettings.tsx";
import { planKidDay, studyPlans } from "../../lib/live/kid-plan.ts";
import { childProjects } from "../../lib/live/projects.ts";
import { SwitchToParent } from "./SwitchToParent.tsx";
import { announceChange, deleteEvent, deleteEventSeries, deleteTask, deleteTaskSeries, setTaskDone, useTasks, type Task } from "../../lib/live/entries.ts";
import { REPEAT_LABEL, type Repeat } from "../../lib/quick/parse.ts";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { setCalendarAudience, useCalendars, type Audience, berlinDate, byDay, dayLabel, disconnectGoogle, sinceText, startGoogle, syncGoogle, timeOf, useConnections, useEvents, type CalEvent, type Connection } from "../../lib/live/google-client.ts";
import { CONNECTIONS, STATUS_LABEL } from "../../lib/live/connections.ts";
import { inviteLink, setupBackend } from "../../lib/setup/backend.ts";
import type { LiveFamily, LiveState } from "../../lib/live/session.ts";
import { EmptyState, Skeleton } from "../EmptyState.tsx";
import { ActionButton, Eyebrow, SectionHeading, StatusChip, SurfaceCard } from "../ui.tsx";

const today = () => new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Berlin" }).format(new Date());

/** Chooses the live view for the current Command route; signed-out and empty states lead back to setup. */
export function LiveCommand({ state, signOut }: { state: LiveState; signOut: () => Promise<void> }) {
  const path = usePathname().replace(/\/$/, "");
  if (state.kind === "loading" || state.kind === "preview") return <Skeleton lines={4} label="Familie wird geladen" />;
  if (state.kind === "error") {
    return <Gate title="Die Familie konnte nicht geladen werden." text="Bitte Internetverbindung prüfen und die Seite neu laden." />;
  }
  if (state.kind === "signedOut") {
    return <Gate title="Bitte melde dich an." text="Mit deiner E-Mail-Adresse und deinem Passwort siehst du eure Familie." href="/einrichten" cta="Zur Anmeldung" />;
  }
  if (state.kind === "noFamily") {
    return (
      <div className="fo-live">
        <Gate title="Noch keine Familie eingerichtet." text="Leg in wenigen Schritten eure Familie an." href="/einrichten" cta="Familie einrichten" />
        <p className="fo-live-small">Du begleitest ein Kind aus einer anderen Familie? <Link href="/begleiten">Zu „Kind begleiten“</Link></p>
      </div>
    );
  }
  const { family, email } = state;
  const meMember = family.members.find(m => m.isMe);
  if (meMember?.role === "child") {
    return (
      <div className="fo-live">
        <Gate title="Das ist die Ansicht für Eltern." text={`Dieses Gerät ist gerade mit ${meMember.name} verbunden. Dort findet ${meMember.name} den eigenen Tag.`} href="/explore" cta={`Zu ${meMember.name}s Tag`} />
        <SwitchToParent childName={meMember.name} />
      </div>
    );
  }
  // "Verbindungen" moved into "Familie"; the old address stays because Google/beste.schule return there after sign-in.
  const view = path.endsWith("/kalender") ? <LiveCalendar family={family} />
    : path.endsWith("/planung") ? <LivePlanning family={family} />
    : path.endsWith("/profil") || path.endsWith("/verbindungen") ? <LiveProfile family={family} email={email} signOut={signOut} />
    : <LiveHome family={family} />;
  return <>{view}<QuickAdd family={family} /><AutoBeste /></>;
}

/** Background refresh of school data (beste.schule) when parents open the app; renders nothing. */
function AutoBeste() { useAutoBesteSync(); return null; }

function Gate({ title, text, href, cta }: { title: string; text: string; href?: string; cta?: string }) {
  return (
    <div className="fo-live">
      <EmptyState title={title} action={href ? <Link className="fo-button fo-button--primary" href={href}>{cta}</Link> : undefined}>{text}</EmptyState>
    </div>
  );
}

function Head({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <header className="fo-viewhead">
      <Eyebrow as="p">{eyebrow}</Eyebrow>
      <h1>{title}</h1>
      {text && <p>{text}</p>}
    </header>
  );
}

const kids = (f: LiveFamily) => f.members.filter(m => m.role === "child");
const adults = (f: LiveFamily) => f.members.filter(m => m.role !== "child");

function LiveHome({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe);
  const google = useConnections();
  const range = useRange(1);
  const ev = useEvents(range.from, range.to);
  useAutoSync(google.items, () => { google.reload(); ev.reload(); });
  const connected = google.items.length > 0;
  const todayEvents = byDay(ev.events, range.day, 1)[0].events;
  const children = kids(family);
  const steps: { done: boolean; title: string; text: string; href: string; Icon: typeof Users }[] = [
    { done: children.length > 0, title: "Kinder eintragen", text: children.length ? children.map(c => c.name).join(", ") : "Noch keine Kinder.", href: "/einrichten", Icon: Users },
    { done: adults(family).length > 1, title: "Partner einladen", text: adults(family).length > 1 ? "Ihr plant zu zweit." : "Teile einen Einladungslink.", href: "/command/profil#live-invite", Icon: UserPlus },
    { done: connected, title: "Google Kalender verbinden", text: connected ? `Verbunden: ${google.items.map(c => c.account).join(", ")}` : "Dann erscheinen deine Termine hier.", href: "/command/profil#live-calendars", Icon: CalendarDays },
    { done: false, title: "Kindergeräte verbinden", text: "Ticket zeigen, Kind scannt, PIN wählen, fertig.", href: "/command/profil#live-kids", Icon: Smartphone }
  ];
  return (
    <div className="fo-live">
      <Head eyebrow={today()} title={`Hallo${me ? ` ${me.name}` : ""}.`} text={family.familyName} />
      <KidsToday family={family} />
      <section aria-labelledby="live-today">
        <SectionHeading id="live-today" title="Heute" />
        {ev.loading ? <Skeleton lines={2} label="Termine werden geladen" />
          : todayEvents.length ? <EventList events={todayEvents} family={family} />
          : connected ? <EmptyState title="Heute steht nichts an.">Dein Google Kalender ist verbunden. Neue Termine erscheinen hier automatisch.</EmptyState>
          : <EmptyState title="Noch keine Termine." action={<Link className="fo-button fo-button--secondary" href="/command/profil#live-calendars"><Plug size={16} aria-hidden="true" />Google Kalender verbinden</Link>}>
              Verbinde deinen Google Kalender, dann steht hier, was heute ansteht.
            </EmptyState>}
      </section>
      <OpenTasks family={family} />
      {steps.slice(0, 3).some(x => !x.done) && <section aria-labelledby="live-start">
        <SectionHeading id="live-start" title="So geht es weiter" />
        <ol className="fo-live-steps">
          {steps.map(s => (
            <li key={s.title} data-done={s.done}>
              <Link href={s.href}>
                <s.Icon size={20} aria-hidden="true" />
                <span><strong>{s.title}</strong><small>{s.text}</small></span>
                {s.done ? <StatusChip tone="success">Erledigt</StatusChip> : <StatusChip>Offen</StatusChip>}
              </Link>
            </li>
          ))}
        </ol>
      </section>}
    </div>
  );
}

/** One line per child: today's homework, next class test with learning-plan progress, running project (B1). */
function KidsToday({ family }: { family: LiveFamily }) {
  const { loading, tasks } = useTasks();
  const day = berlinDate(new Date());
  const children = kids(family);
  if (!children.length) return null;
  return (
    <section aria-labelledby="live-kids-today">
      <SectionHeading id="live-kids-today" title="Kinder heute" />
      {loading ? <Skeleton lines={2} label="Kinder werden geladen" /> : (
        <ul className="fo-live-kids">
          {children.map(c => {
            const mine = tasks.filter(t => t.childId === c.personId);
            const d = planKidDay(mine, day), exam = studyPlans(mine, day)[0], proj = childProjects(mine, day).planned[0];
            return (
              <li key={c.personId}>
                <strong>{c.name}</strong>
                <span>{d.total ? `Heute ${d.doneCount} von ${d.total} erledigt${d.allDone ? " ✓" : ""}` : "Heute nichts zu tun"}</span>
                {exam && <span>{exam.subject}-Arbeit {dayLabel(exam.testDay)} · Lernplan {exam.done}/{exam.steps.length}</span>}
                {proj && <span>{proj.project.title} · {proj.done}/{proj.steps.length} Schritte</span>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function LiveCalendar({ family }: { family: LiveFamily }) {
  const google = useConnections();
  const range = useRange(7);
  const ev = useEvents(range.from, range.to);
  useAutoSync(google.items, () => { google.reload(); ev.reload(); });
  const days = byDay(ev.events, range.day, 7);
  return (
    <div className="fo-live">
      <Head eyebrow="Kalender" title="Die nächsten 7 Tage" text={family.familyName} />
      {ev.loading ? <Skeleton lines={4} label="Termine werden geladen" />
        : google.items.length === 0 && ev.events.length === 0
          ? <EmptyState title="Der Kalender ist noch leer." action={<Link className="fo-button fo-button--secondary" href="/command/profil#live-calendars"><CalendarPlus size={16} aria-hidden="true" />Google Kalender verbinden</Link>}>
              Tippe unten auf „Eintragen“ und schreib zum Beispiel „Freitag 15 Uhr Schwimmen“. Oder verbinde deinen Google Kalender.
            </EmptyState>
          : days.map(d => (
            <section key={d.day} aria-label={dayLabel(d.day)}>
              <SectionHeading level={3} title={d.day === range.day ? `Heute, ${dayLabel(d.day)}` : dayLabel(d.day)} />
              {d.events.length ? <EventList events={d.events} family={family} /> : <p className="fo-live-small">Keine Termine.</p>}
            </section>
          ))}
      {google.items.length > 0 && <p className="fo-live-small">Deine Google-Termine siehst nur du. Termine „für die ganze Familie“ sehen alle.</p>}
    </div>
  );
}

/** Trash button; for a series it first asks inline whether to remove only this entry or the series from today on. */
function DeleteButton({ title, series, one, all }: { title: string; series: boolean; one: () => Promise<unknown>; all: () => Promise<unknown> }) {
  const [asking, setAsking] = useState(false);
  if (!series) {
    return (
      <button type="button" className="fo-live-icon" aria-label={`${title} löschen`}
        onClick={() => { if (window.confirm(`„${title}“ löschen?`)) void one().then(announceChange); }}>
        <Trash2 size={16} aria-hidden="true" />
      </button>
    );
  }
  if (!asking) {
    return (
      <button type="button" className="fo-live-icon" aria-label={`${title} löschen`} aria-expanded={false} onClick={() => setAsking(true)}>
        <Trash2 size={16} aria-hidden="true" />
      </button>
    );
  }
  return (
    <span className="fo-live-delete" role="group" aria-label={`„${title}“ löschen`}>
      <button type="button" onClick={() => void one().then(announceChange)}>Nur diesen</button>
      <button type="button" onClick={() => void all().then(announceChange)}>Alle ab heute</button>
      <button type="button" aria-label="Nicht löschen" onClick={() => setAsking(false)}><X size={14} aria-hidden="true" /></button>
    </span>
  );
}

function EventList({ events, family }: { events: CalEvent[]; family: LiveFamily }) {
  const meId = family.members.find(m => m.isMe)?.personId;
  const name = (e: CalEvent) => e.visibility === "family" ? "Familie" : e.visibility === "adults" ? "Eltern" : family.members.find(m => m.personId === e.ownerId && !m.isMe)?.name;
  const editable = (e: CalEvent) => e.source === "manual" && (e.ownerId === meId || family.members.some(m => m.personId === e.ownerId && m.role === "child"));
  return (
    <ul className="fo-live-events">
      {events.map(e => (
        <li key={e.id}>
          <span className="fo-live-events__time">{e.allDay ? "Ganztägig" : `${timeOf(e.startsAt!)}–${timeOf(e.endsAt!)}`}</span>
          <span>
            <strong>{e.title}</strong>
            {name(e) && <small className="fo-live-who">{name(e)}</small>}
            {e.recurrence && <small className="fo-live-repeat"><Repeat2 size={12} aria-hidden="true" /> {REPEAT_LABEL[e.recurrence as Repeat]}</small>}
            {e.location && <small><MapPin size={12} aria-hidden="true" /> {e.location}</small>}
          </span>
          {editable(e) ? (
            <span className="fo-live-actions">
              <EditEventButton event={e} mine={e.ownerId === meId} />
              <DeleteButton title={e.title} series={!!e.seriesId}
                one={() => deleteEvent(e.id)} all={() => deleteEventSeries(e.seriesId!)} />
            </span>
          ) : <span />}
        </li>
      ))}
    </ul>
  );
}

const dueText = (t: Task, today: string) => !t.dueOn ? "ohne Frist" : t.dueOn < today ? `überfällig (${dayLabel(t.dueOn)})` : t.dueOn === today ? "bis heute" : `bis ${dayLabel(t.dueOn)}`;

/** "Mia" / "Mia, selbst eingetragen" / "Bitte von Mia an dich". */
function taskWho(t: Task, family: LiveFamily): string {
  const name = (id: string | null) => family.members.find(m => m.personId === id)?.name ?? "";
  const forMe = family.members.find(m => m.personId === t.childId)?.isMe;
  if (t.byChild && forMe) return `Bitte von ${name(t.createdBy)} an dich`;
  if (t.byChild && t.createdBy === t.childId) return `${name(t.childId)}, selbst eingetragen`;
  return name(t.childId);
}

function TaskList({ tasks, family }: { tasks: Task[]; family: LiveFamily }) {
  const today = berlinDate(new Date());
  return (
    <ul className="fo-live-tasks">
      {tasks.map(t => (
        <li key={t.id} data-done={t.done}>
          <label>
            <input type="checkbox" checked={t.done} onChange={e => void setTaskDone(t.id, e.target.checked).then(announceChange)} />
            <span><strong>{t.title}</strong><small>{taskWho(t, family)} · {t.done ? "erledigt" : dueText(t, today)}{t.recurrence ? ` · ${REPEAT_LABEL[t.recurrence as Repeat].toLowerCase()}` : ""}</small></span>
          </label>
          <span className="fo-live-actions">
            {family.members.some(m => m.personId === t.childId && m.role === "child") && <EditTaskButton task={t} />}
            <DeleteButton title={t.title} series={!!t.seriesId}
              one={() => deleteTask(t.id)} all={() => deleteTaskSeries(t.seriesId!)} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function OpenTasks({ family }: { family: LiveFamily }) {
  const { loading, tasks } = useTasks();
  const today = berlinDate(new Date());
  const meId = family.members.find(m => m.isMe)?.personId;
  // Requests a child sent to me always show; other tasks when due within two days.
  const soon = tasks.filter(t => !t.done && ((t.byChild && t.childId === meId) || !t.dueOn || t.dueOn <= addDaysYmd(today, 2)))
    .sort((a, b) => Number(b.byChild && b.childId === meId) - Number(a.byChild && a.childId === meId)).slice(0, 6);
  if (loading || soon.length === 0) return null;
  return (
    <section aria-labelledby="live-tasks">
      <SectionHeading id="live-tasks" title="Aufgaben" action={<Link className="fo-live-link" href="/command/planung">Alle</Link>} />
      <TaskList tasks={soon} family={family} />
    </section>
  );
}
const addDaysYmd = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Today (Berlin) and a window of n days as ISO bounds. Stable for the life of the component. */
function useRange(days: number) {
  const [r] = useState(() => {
    const day = berlinDate(new Date());
    return { day, from: new Date(Date.parse(`${day}T00:00:00Z`) - 2 * 3600e3).toISOString(), to: new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString() };
  });
  return r;
}

/** Refreshes Google at most every 15 minutes while a parent looks at the app; failures stay visible on the connection. */
function useAutoSync(items: Connection[], after: () => void) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current || items.length === 0) return;
    const stale = items.some(c => !c.lastSyncedAt || Date.now() - Date.parse(c.lastSyncedAt) > 15 * 60_000);
    if (!stale) return;
    done.current = true;
    void syncGoogle().then(after);
  }, [items, after]);
}

const RESULT_TEXT: Record<string, { tone: "success" | "warning"; text: string }> = {
  "verbunden": { tone: "success", text: "Google Kalender verbunden. Deine Termine sind da." },
  "verbunden-ohne-termine": { tone: "warning", text: "Verbunden, aber die Termine konnten noch nicht geladen werden. Tippe auf „Jetzt aktualisieren“." },
  "abgebrochen": { tone: "warning", text: "Verbinden abgebrochen. Du kannst es jederzeit noch einmal versuchen." },
  "keine-berechtigung": { tone: "warning", text: "Google hat das Lesen der Kalender nicht erlaubt. Bitte beim Verbinden das Häkchen für den Kalender setzen." },
  "abgelaufen": { tone: "warning", text: "Der Vorgang hat zu lange gedauert. Bitte noch einmal verbinden." },
  "nicht-eingerichtet": { tone: "warning", text: "Google ist auf dem Server noch nicht eingerichtet." },
  "fehler": { tone: "warning", text: "Verbinden hat nicht geklappt. Bitte noch einmal versuchen." }
};
const noSubscribe = () => () => {};
/** Result of the Google redirect, captured once at page load (the address bar is cleaned right after). */
const GOOGLE_RESULT = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("google");

const AUDIENCE: { id: Audience; label: string; text: string }[] = [
  { id: "private", label: "Nur ich", text: "Nur du siehst diese Termine" },
  { id: "adults", label: "Eltern", text: "Du und die anderen Erwachsenen" },
  { id: "family", label: "Alle", text: "Die ganze Familie, auch die Kinder" }
];

/** Per Google calendar: who sees it — only me, the grown-ups, or everyone. Default: only me. Applies at once. */
function CalendarShares({ connectionId }: { connectionId: string }) {
  const cals = useCalendars(connectionId);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (cals.loading) return null;
  if (cals.items.length === 0) return <p className="fo-live-small">Nach dem nächsten Aktualisieren kannst du hier wählen, wer welchen Kalender sieht.</p>;
  const choose = async (id: string, audience: Audience) => {
    setPending(id); setError(null);
    const m = await setCalendarAudience(connectionId, id, audience);
    setPending(null); if (m) setError(m); cals.reload();
  };
  return (
    <div className="fo-live-shares">
      <h3>Wer sieht welchen Kalender?</h3>
      {cals.items.map(cal => (
        <fieldset key={cal.id} className="fo-live-share" disabled={pending === cal.id} aria-busy={pending === cal.id}>
          <legend><strong>{cal.name}</strong></legend>
          <div className="fo-live-segment">
            {AUDIENCE.map(a => (
              <label key={a.id}>
                <input type="radio" name={`aud-${cal.id}`} value={a.id} checked={cal.audience === a.id} onChange={() => void choose(cal.id, a.id)} />
                <span>{a.label}</span>
              </label>
            ))}
          </div>
          <small>{AUDIENCE.find(a => a.id === cal.audience)?.text}</small>
        </fieldset>
      ))}
      {error && <p className="fo-status fo-status--warning" role="alert">{error}</p>}
    </div>
  );
}

const BESTE_RESULT = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("beste");
const BESTE_TEXT: Record<string, { tone: "success" | "warning"; text: string }> = {
  "verbunden": { tone: "success", text: "beste.schule ist verbunden. Hausaufgaben und Klassenarbeiten sind übernommen." },
  "verbunden-ohne-daten": { tone: "warning", text: "Verbunden, aber die Daten konnten noch nicht geladen werden. Bitte „Jetzt aktualisieren“ tippen." },
  "abgebrochen": { tone: "warning", text: "Die Verbindung wurde bei beste.schule abgebrochen. Du kannst es jederzeit noch einmal versuchen." },
  "abgelaufen": { tone: "warning", text: "Das hat zu lange gedauert. Bitte noch einmal auf „Mit beste.schule verbinden“ tippen." },
  "fehler": { tone: "warning", text: "Die Verbindung hat nicht geklappt. Bitte noch einmal versuchen." },
  "nicht-eingerichtet": { tone: "warning", text: "beste.schule ist auf dem Server noch nicht eingerichtet." }
};

/** beste.schule per child: connect, refresh, disconnect. Read-only: homework and announced exams, never grades. */
function BesteLive({ family }: { family: LiveFamily }) {
  const conns = useBesteConnections();
  const result = useSyncExternalStore(noSubscribe, () => BESTE_RESULT, () => null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => { if (result) history.replaceState(null, "", window.location.pathname); }, [result]);
  const notice = result ? BESTE_TEXT[result] : undefined;
  const children = family.members.filter(m => m.role === "child");
  const act = async (fn: () => Promise<string | null | void>) => { setBusy(true); setMessage(null); const m = await fn(); setBusy(false); if (m) setMessage(m); conns.reload(); };
  return (
    <div className="fo-live-google">
      {notice && <p className={`fo-status fo-status--${notice.tone}`} role="status">{notice.text}</p>}
      {conns.loading ? <Skeleton lines={1} label="Verbindung wird geladen" /> : children.map(child => {
        const c = conns.items.find(x => x.childId === child.personId);
        return (
          <div key={child.personId} className="fo-live-beste">
            <p><strong>{child.name}</strong>{c ? <> · verbunden{c.lastSyncedAt ? `, zuletzt ${new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", weekday: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(c.lastSyncedAt))}` : ""}</> : null}</p>
            {c?.status === "reauth_required" && <p className="fo-status fo-status--warning">Die Verbindung ist abgelaufen. Bitte neu verbinden.</p>}
            {c?.status === "error" && <p className="fo-live-small">Der letzte Abgleich hat nicht geklappt ({c.lastError === "student_not_found" ? `kein Kind namens ${child.name} im beste.schule-Konto` : "beste.schule war nicht erreichbar"}).</p>}
            <div className="fo-live-push__row">
              {!c || c.status === "reauth_required"
                ? <ActionButton disabled={busy} onClick={() => void act(() => startBeste(child.personId))}><Plug size={16} aria-hidden="true" />{c ? "Neu verbinden" : "Mit beste.schule verbinden"}</ActionButton>
                : <>
                    <ActionButton tone="secondary" disabled={busy} onClick={() => void act(async () => { const r = await syncBesteNow(); return r.ok ? null : r.message ?? "Aktualisieren hat nicht geklappt."; })}><RefreshCw size={16} aria-hidden="true" />Jetzt aktualisieren</ActionButton>
                    <ActionButton tone="quiet" disabled={busy} onClick={() => { if (window.confirm(`beste.schule für ${child.name} trennen? Offene Hausaufgaben aus beste.schule werden entfernt, erledigte bleiben.`)) void act(() => disconnectBeste(c.id)); }}>Trennen</ActionButton>
                  </>}
            </div>
          </div>
        );
      })}
      {message && <p className="fo-status fo-status--warning" role="alert">{message}</p>}
      <p className="fo-live-small">familyOS liest nur Hausaufgaben und angekündigte Klassenarbeiten. Keine Noten, keine Stundeninhalte. Abgleich beim Öffnen der App und jeden Abend.</p>
    </div>
  );
}

function GoogleLive() {
  const google = useConnections();
  const result = useSyncExternalStore(noSubscribe, () => GOOGLE_RESULT, () => null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => { if (result) history.replaceState(null, "", window.location.pathname); }, [result]);
  const notice = result ? RESULT_TEXT[result] : undefined;
  const act = async (fn: () => Promise<string | null | void>) => { setBusy(true); setMessage(null); const m = await fn(); setBusy(false); if (m) setMessage(m); google.reload(); };
  return (
    <div className="fo-live-google">
      {notice && <p className={`fo-status fo-status--${notice.tone}`} role="status">{notice.text}</p>}
      {google.loading ? <Skeleton lines={1} label="Verbindung wird geladen" /> : google.items.length === 0
        ? <ActionButton disabled={busy} onClick={() => void act(startGoogle)}><CalendarPlus size={16} aria-hidden="true" />Mit Google verbinden</ActionButton>
        : google.items.map(c => (
          <div key={c.id} className="fo-live-google__row">
            <p><strong>{c.account}</strong><br />
              <small>{c.status === "connected" ? `Aktualisiert ${sinceText(c.lastSyncedAt)}` : c.status === "reauth_required" ? "Zugriff abgelaufen. Bitte neu verbinden." : `Letzte Aktualisierung fehlgeschlagen (${sinceText(c.lastSyncedAt)} zuletzt erfolgreich).`}</small></p>
            <div className="fo-live-google__actions">
              {c.status === "reauth_required"
                ? <ActionButton disabled={busy} onClick={() => void act(startGoogle)}>Neu verbinden</ActionButton>
                : <ActionButton tone="secondary" disabled={busy} onClick={() => void act(async () => { const r = await syncGoogle(); return r.ok ? null : r.message ?? (r.reconnect ? "Zugriff abgelaufen. Bitte neu verbinden." : "Aktualisieren hat nicht geklappt."); })}><RefreshCw size={16} aria-hidden="true" />Jetzt aktualisieren</ActionButton>}
              <ActionButton tone="quiet" disabled={busy} onClick={() => { if (window.confirm(`${c.account} trennen? Die Google-Termine werden aus familyOS gelöscht. In Google bleibt alles erhalten.`)) void act(() => disconnectGoogle(c.id)); }}><Unplug size={16} aria-hidden="true" />Trennen</ActionButton>
            </div>
            {c.status === "connected" && <CalendarShares connectionId={c.id} />}
          </div>
        ))}
      {message && <p className="fo-status fo-status--warning" role="alert">{message}</p>}
      <p className="fo-live-small">familyOS liest nur. Es ändert nichts in deinem Google Kalender. Neue Kalender siehst zuerst nur du.</p>
    </div>
  );
}

function LivePlanning({ family }: { family: LiveFamily }) {
  const children = kids(family);
  const { loading, tasks } = useTasks();
  return (
    <div className="fo-live">
      <Head eyebrow="Planung" title="Aufgaben" text="Die Kinder haken ab, ihr seht es sofort." />
      {children.length === 0
        ? <EmptyState title="Noch keine Kinder eingetragen." action={<Link className="fo-button fo-button--primary" href="/einrichten">Kinder eintragen</Link>} />
        : loading ? <Skeleton lines={3} label="Aufgaben werden geladen" />
        : children.map(c => {
          const own = tasks.filter(t => t.childId === c.personId).sort((a, b) => Number(a.done) - Number(b.done));
          return (
            <SurfaceCard key={c.personId} aria-label={c.name}>
              <SectionHeading level={3} title={c.name} />
              {own.length ? <TaskList tasks={own} family={family} />
                : <p className="fo-live-small">Noch keine Aufgaben. Tippe auf „Eintragen“, zum Beispiel „{c.name} Mathe-Hausaufgabe bis Donnerstag“.</p>}
            </SurfaceCard>
          );
        })}
    </div>
  );
}

/** Invite the other parent from the profile (not only during setup). Link: 7 days, single use. */
function PartnerInvite({ family }: { family: LiveFamily }) {
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const adults = family.members.filter(m => m.role !== "child").length;
  const create = async () => {
    setBusy(true); setError(null); setCopied(false);
    try {
      const token = await setupBackend().createInvite(family.familyId);
      const url = inviteLink(window.location.origin, process.env.NEXT_PUBLIC_ASSET_BASE ?? "", token);
      setLink(url);
      if (typeof navigator.share === "function") {
        try { await navigator.share({ title: "Einladung zu familyOS", text: `Komm in unseren Familienplaner ${family.familyName}`, url }); } catch { /* closed: link stays visible */ }
      }
    } catch { setError("Die Einladung konnte nicht erstellt werden. Bitte noch einmal versuchen."); }
    finally { setBusy(false); }
  };
  const copy = async () => { if (!link) return; try { await navigator.clipboard.writeText(link); setCopied(true); } catch { /* user can select the field */ } };
  return (
    <section aria-labelledby="live-invite">
      <SectionHeading id="live-invite" title={adults > 1 ? "Weitere Person einladen" : "Partner einladen"} />
      <p className="fo-live-small">Schick den Link per Nachricht. Wer ihn öffnet, meldet sich an und ist sofort in eurer Familie. Der Link gilt 7 Tage und nur einmal.</p>
      <ActionButton onClick={() => void create()} disabled={busy}><Share2 size={16} aria-hidden="true" />{link ? "Neuen Link erstellen" : "Einladung teilen"}</ActionButton>
      {link && <div className="fo-live-invite">
        <label htmlFor="partner-link">Einladungslink</label>
        <input id="partner-link" readOnly value={link} onFocus={e => e.currentTarget.select()} />
        <button type="button" className="fo-button fo-button--secondary" onClick={() => void copy()}>{copied ? <><Check size={16} aria-hidden="true" />Kopiert</> : <><Copy size={16} aria-hidden="true" />Kopieren</>}</button>
      </div>}
      {error && <p className="fo-status fo-status--warning" role="alert">{error}</p>}
    </section>
  );
}

/**
 * "Familie": everything to set up, grouped by who it is about (Sprint 2, B5).
 * Kinder (devices, school) · Erwachsene (partner) · Kalender (Google, who sees what) · Erinnerungen · Konto.
 */
function LiveProfile({ family, email, signOut }: { family: LiveFamily; email: string; signOut: () => Promise<void> }) {
  return (
    <div className="fo-live">
      <Head eyebrow="Familie" title={family.familyName} text="Hier richtest du alles ein – nach Personen sortiert." />
      <section aria-labelledby="live-kids" id="live-kids">
        <SectionHeading id="live-kids-h" title="Kinder" action={<Link className="fo-live-link" href="/einrichten">Kind hinzufügen</Link>} />
        <MemberList members={kids(family)} />
        <h3 className="fo-live-subhead">Geräte der Kinder</h3>
        <DeviceTickets family={family} />
        <h3 className="fo-live-subhead">Schule (beste.schule)</h3>
        <BesteLive family={family} />
        <h3 className="fo-live-subhead">Weitere Bezugspersonen (Patchwork)</h3>
        <ChildShares family={family} />
      </section>
      <section aria-labelledby="live-adults">
        <SectionHeading id="live-adults" title="Erwachsene" />
        <MemberList members={adults(family)} />
        <PartnerInvite family={family} />
      </section>
      <section aria-labelledby="live-calendars" id="live-calendars">
        <SectionHeading id="live-calendars-h" title="Kalender" />
        <p className="fo-live-small">Verbinde Google Kalender und wähle, wer welchen Kalender sieht.</p>
        <GoogleLive />
      </section>
      <PushSettings />
      <section aria-labelledby="live-account">
        <SectionHeading id="live-account" title="Konto" />
        <p className="fo-live-small">Angemeldet als {email}</p>
        <ActionButton tone="quiet" onClick={() => void signOut()}><LogOut size={16} aria-hidden="true" />Abmelden</ActionButton>
      </section>
    </div>
  );
}

function MemberList({ members }: { members: LiveFamily["members"] }) {
  if (!members.length) return <p className="fo-live-small">Noch niemand eingetragen.</p>;
  return (
    <ul className="fo-live-members">
      {members.map(m => <li key={m.personId}><span aria-hidden="true">{m.name[0]}</span><strong>{m.name}{m.isMe ? " (du)" : ""}</strong><small>{m.role === "child" ? "Kind" : "Erwachsen"}</small></li>)}
    </ul>
  );
}

/** Connections overview, used in live and preview mode alike (it shows no family data). */
export function Connections({ footer, live }: { footer?: ReactNode; live?: Record<string, ReactNode> }) {
  const google = live?.google_calendar;
  return (
    <div className="fo-live">
      <Head eyebrow="Verbindungen" title="Woher kommen eure Daten?" text={google ? "familyOS verbindet sich nur über offizielle Wege und nur mit eurer Zustimmung." : "familyOS verbindet sich nur über offizielle Wege und nur mit eurer Zustimmung. In dieser Vorschau ist nichts verbunden."} />
      <ul className="fo-live-connections">
        {CONNECTIONS.map(c => (
          <li key={c.id}>
            <SurfaceCard aria-labelledby={`con-${c.id}`}>
              <div className="fo-section-heading"><h2 id={`con-${c.id}`}>{c.name}</h2><StatusChip tone={c.status === "next" ? "success" : c.status === "needs_info" ? "warning" : "secondary"}>{live?.[c.id] ? "Verfügbar" : STATUS_LABEL[c.status]}</StatusChip></div>
              <p>{c.what}</p>
              {live?.[c.id]}
              {!live?.[c.id] && <>
                <p className="fo-live-small"><strong>So wird es funktionieren:</strong></p>
                <ul className="fo-live-how">{c.how.map(h => <li key={h}>{h}</li>)}</ul>
                <p className="fo-live-small">{c.until}</p>
              </>}
            </SurfaceCard>
          </li>
        ))}
      </ul>
      {footer}
    </div>
  );
}
