"use client";
/**
 * Parent views with the family's real data (live mode). Shown instead of the demo screens once signed in.
 * Only what exists is shown; empty areas say what to do next. Nothing claims a connection that does not exist.
 */
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowRightLeft, BarChart3, GraduationCap, Bell, Palette, Smile, CalendarDays, Check, ChevronRight, Copy, Gift, Share2, CalendarPlus, LogOut, MapPin, Plug, RefreshCw, Repeat2, Trash2, Unplug, UserPlus, Users, X } from "lucide-react";
import { QuickAdd } from "./QuickAdd.tsx";
import { DeviceTickets } from "./DeviceTickets.tsx";
import { ChildShares } from "./ChildShares.tsx";
import { RewardsAdmin, RewardsNudge } from "./Rewards.tsx";
import { MoodTrends } from "./MoodTrends.tsx";
import { LearningOverview } from "./LearningOverview.tsx";
import { Art } from "./CoachArt.tsx";
import type { CoachArtId } from "../../lib/art/coach-art.ts";
import { parentTip } from "../../lib/live/parent-tip.ts";
import { FamilyStats } from "./FamilyStats.tsx";
import { useExamTopics } from "../../lib/live/exam-topics.ts";
import { FamilyTaktColors } from "./TaktColors.tsx";
import { useTaktColors } from "../../lib/live/look-client.ts";
import { TaktKnot, TaktLegend, type TaktPart } from "./TaktKnot.tsx";
import { taktStreak, type PersonColor } from "../../lib/live/takt.ts";
import { artUrl } from "../../lib/art/paths.ts";
import { EditEventButton, EditTaskButton } from "./EditEntry.tsx";
import { disconnectBeste, startBeste, syncBesteNow, useAutoBesteSync, useBesteConnections } from "../../lib/live/beste-client.ts";
import { PushSettings } from "./PushSettings.tsx";
import { planKidDay, stepLabel, studyPlans } from "../../lib/live/kid-plan.ts";
import { SwitchToParent } from "./SwitchToParent.tsx";
import { UndoToast } from "./UndoToast.tsx";
import { offerUndo } from "../../lib/live/undo.ts";
import { announceChange, deleteEvent, deleteEventSeries, deleteTask, deleteTaskSeries, reassignTask, setSeriesDays, setTaskDone, setTaskKind, useTasks, type Task } from "../../lib/live/entries.ts";
import { parentView, RULE_LABEL } from "../../lib/live/parent-tasks.ts";
import { moodFace, useChildMoods } from "../../lib/live/mood-client.ts";
import { REPEAT_LABEL, type Repeat } from "../../lib/quick/parse.ts";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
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
    return <Gate title="Bitte melde dich an." text="Melde dich mit deinem Google-Konto an, dann siehst du eure Familie." href="/einrichten" cta="Anmelden" />;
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
    : path.endsWith("/planung") ? <Suspense fallback={null}><LivePlanning family={family} /></Suspense>
    : path.endsWith("/stimmung") ? <MoodTrends family={family} />
    : path.endsWith("/statistik") ? <FamilyStats family={family} />
    : path.endsWith("/lernen") ? <LearningOverview family={family} />
    : path.endsWith("/profil") || path.endsWith("/verbindungen") ? <LiveProfile family={family} email={email} signOut={signOut} />
    : <LiveHome family={family} />;
  return <>{view}<QuickAdd family={family} /><AutoBeste /><UndoToast /></>;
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

/** Page head; with `art` it becomes the paper hero of the Lerncoach look (one original picture per screen). */
function Head({ eyebrow, title, text, art }: { eyebrow: string; title: string; text?: string; art?: CoachArtId }) {
  if (art) return (
    <header className="fo-coach-hero fo-parent-hero">
      <Art id={art} size="card" eager />
      <span><Eyebrow as="p">{eyebrow}</Eyebrow><h1>{title}</h1>{text && <p>{text}</p>}</span>
    </header>
  );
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

/**
 * Heute (Sprint 2, B1 – reworked): a calm bento start page. One sentence says how the day looks, then tiles,
 * each with one job: what's next, one tile per child in the child's own colour (progress ring, next test),
 * my own tasks and the children's requests (tick off right here), tomorrow. Setup steps live in "Familie".
 */
function LiveHome({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe);
  const google = useConnections();
  const range = useRange(2);
  const ev = useEvents(range.from, range.to);
  useAutoSync(google.items, () => { google.reload(); ev.reload(); });
  const { loading, tasks } = useTasks();
  const { colors } = useTaktColors(family.members);
  const [now] = useState(() => Date.now());
  const tomorrow = addDaysYmd(range.day, 1);
  const [todayEv, tomorrowEv] = byDay(ev.events, range.day, 2).map(d => d.events);
  const upcoming = todayEv.filter(e => e.allDay || Date.parse(e.endsAt ?? "") > now);
  const next = upcoming.find(e => !e.allDay) ?? upcoming[0];
  const children = kids(family).map(c => {
    const mine = tasks.filter(t => t.childId === c.personId);
    return { ...c, day: planKidDay(mine, range.day), exam: studyPlans(mine, range.day)[0], dueTomorrow: mine.filter(t => !t.done && t.dueOn === tomorrow).length };
  });
  // A repeating task (Plank, Englisch lernen) counts only on its own day: no missed or future copies here.
  const myTasks = tasks.filter(t => !t.done && me && t.childId === me.personId && (!t.seriesId || t.dueOn === range.day))
    .sort((x, y) => Number(y.byChild) - Number(x.byChild) || (x.dueOn ?? "9999").localeCompare(y.dueOn ?? "9999"));
  const parts: TaktPart[] = family.members.map(m => {
    const mine = tasks.filter(t => t.childId === m.personId);
    const d = planKidDay(mine, range.day);
    return { id: m.personId, name: m.isMe ? "Du" : m.name, color: colors[m.personId], done: d.doneCount, total: d.total,
      href: `/command/planung?kind=${m.personId}` };
  });
  const open = parts.filter(p => p.total > p.done);
  const streak = taktStreak(tasks.filter(t => children.some(c => c.personId === t.childId)), range.day);
  const soon = children.flatMap(c => studyPlans(tasks.filter(t => t.childId === c.personId), range.day).map(p => ({ ...p, who: c.name })))
    .sort((x, y) => x.testDay.localeCompare(y.testDay)).slice(0, 3);
  const topics = useExamTopics(soon.map(p => p.eventId));
  const headline = loading ? " " : open.length === 0 ? "Alle im Takt." : open.length === 1 ? "Fast im Takt." : "Heute im Takt bleiben.";
  const sub = loading ? "" : open.length === 0 ? "Euer Tag ist geschlossen. Genießt die Zeit." :
    `${open.map(p => `${p.name === "Du" ? "Dir" : p.name} fehlen noch ${p.total - p.done}`).join(", ")} – dann schließt sich euer Tag.`;
  return (
    <div className="fo-live">
      <header className="fo-takt-head">
        <p className="fo-home-date">{today()}</p>
        <h1>{headline}</h1>
        {sub && <p className="fo-takt-head__sub">{sub}</p>}
      </header>
      <section className="fo-takt-hero" aria-label="Familien-Takt">
        <TaktKnot parts={parts} size={250} label={`Familien-Takt: ${parts.filter(p => p.total <= p.done).length} von ${parts.length} Teilen geschlossen`} />
        <TaktLegend parts={parts} />
        <p className="fo-live-small fo-takt-hint">Tippe auf einen Namen, um seine Aufgaben zu sehen.</p>
        {streak >= 2 && <p className="fo-takt-streak">{streak} Takt-Tage in Folge</p>}
      </section>
      <div className="fo-bento">
        <RewardsNudge />
        <Link href="/command/kalender" className="fo-tile fo-tile--wide fo-tile--next">
          <span className="fo-tile__label"><CalendarDays size={16} aria-hidden="true" />Als Nächstes</span>
          {ev.loading ? <Skeleton lines={1} label="Termine werden geladen" />
            : next ? <>
                <strong className="fo-tile__big">{next.allDay ? "Ganztägig" : timeOf(next.startsAt!)}</strong>
                <span className="fo-tile__title">{next.title}</span>
                {upcoming.length > 1 && <span className="fo-tile__meta">danach {upcoming.filter(e => e !== next).slice(0, 2).map(e => `${e.allDay ? "" : `${timeOf(e.startsAt!)} `}${e.title}`).join(" · ")}{upcoming.length > 3 ? " …" : ""}</span>}
              </>
            : <div className="fo-tile__spotrow">
                <span><strong className="fo-tile__big">Frei</strong><span className="fo-tile__meta">{google.items.length ? "Heute steht nichts mehr an." : "Google Kalender unter Familie verbinden."}</span></span>
                {/* eslint-disable-next-line @next/next/no-img-element -- small decorative WebP */}
                <img className="fo-tile__spot" src={artUrl("parent/parent-free-day-240.webp")} alt="" width={96} height={96} loading="lazy" decoding="async" />
              </div>}
        </Link>
        {soon.length > 0 && (
          <section className="fo-tile fo-tile--wide" aria-labelledby="tile-soon">
            <span className="fo-tile__label" id="tile-soon"><CalendarPlus size={16} aria-hidden="true" />Kommt bald</span>
            <ul className="fo-soon">
              {soon.map(p => {
                const kid = children.find(c => c.name === p.who), color = colors[kid?.personId ?? ""] ?? "coral";
                const d = new Date(`${p.testDay}T12:00:00Z`);
                return (
                  <li key={p.eventId}>
                    <span className="fo-soon__date" aria-hidden="true"><small>{new Intl.DateTimeFormat("de-DE", { weekday: "short", timeZone: "UTC" }).format(d).replace(".", "")}</small><strong>{d.getUTCDate()}</strong></span>
                    <span className="fo-soon__text"><strong>{p.subject}-{p.steps[0]?.title.includes("-Test") ? "Test" : "Arbeit"}</strong><small>{p.who} · Lernplan {p.done} von {p.steps.length}</small>
                      {topics[p.eventId] && <details className="fo-soon__topic"><summary>Was drankommt</summary><p>{topics[p.eventId]}</p></details>}</span>
                    <span className="fo-soon__steps" role="img" aria-label={`${p.done} von ${p.steps.length} Lernschritten`} style={{ ["--c" as string]: `var(--fo-person-${color})` } as React.CSSProperties}>
                      {p.steps.map((st, i) => <span key={i} data-done={st.done} />)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <Link href="/command/statistik" className="fo-tile fo-tile--half">
          <span className="fo-tile__label"><BarChart3 size={16} aria-hidden="true" />Statistik</span>
          <span className="fo-tile__title">Wie läuft es?</span>
          <span className="fo-tile__meta">Woche und Wochentage</span>
        </Link>
        <Link href="/command/stimmung" className="fo-tile fo-tile--half">
          <span className="fo-tile__label"><Smile size={16} aria-hidden="true" />Stimmung</span>
          <span className="fo-tile__title">Verlauf der Kinder</span>
          <span className="fo-tile__meta">Gesichter im Vergleich</span>
        </Link>
        <Link href="/command/lernen" className="fo-tile fo-tile--learn">
          <span className="fo-tile--learn__text">
            <span className="fo-tile__label"><GraduationCap size={16} aria-hidden="true" />Lernen</span>
            <span className="fo-tile__title">Lernwege der Kinder</span>
            <span className="fo-tile__meta">Geplant, geschafft, Bitten um Hilfe</span>
          </span>
          <Art id="parent-coach" size="card" />
        </Link>
        <section className="fo-tile fo-tile--mine" aria-labelledby="tile-mine">
          <span className="fo-tile__label" id="tile-mine"><Check size={16} aria-hidden="true" />Meine Aufgaben</span>
          {loading ? <Skeleton lines={1} label="Wird geladen" /> : myTasks.length ? (
            <ul className="fo-tile__checks">
              {myTasks.slice(0, 3).map(t => (
                <li key={t.id} className="fo-tile__checkrow"><button type="button" onClick={() => void setTaskDone(t.id, true).then(r => { if (r.ok) { offerUndo(t.id, t.title, true); announceChange(); } })}>
                  <span className="fo-tile__box" aria-hidden="true" /><span>{t.title}{t.byChild && <small> · Bitte von {family.members.find(m => m.personId === t.createdBy)?.name ?? "einem Kind"}</small>}
                    {t.byChild && t.title.startsWith("Hilfe bei: ") && <small className="fo-coach-tip"> {parentTip(t.title.slice(11))}</small>}</span>
                </button>{t.byChild && <PassOn task={t} family={family} />}</li>
              ))}
              {myTasks.length > 3 && <li><Link className="fo-live-link" href="/command/planung">+ {myTasks.length - 3} weitere</Link></li>}
            </ul>
          ) : <div className="fo-tile__spotrow">
              <span><span className="fo-tile__title">Alles erledigt</span><span className="fo-tile__meta">Für dich ist nichts offen. Genieß die Zeit.</span></span>
              {/* eslint-disable-next-line @next/next/no-img-element -- small decorative WebP */}
              <img className="fo-tile__spot" src={artUrl("parent/parent-all-done-240.webp")} alt="" width={96} height={96} loading="lazy" decoding="async" />
            </div>}
        </section>
        <Link href="/command/kalender" className="fo-tile fo-tile--wide fo-tile--tomorrow">
          <span className="fo-tile__label"><CalendarPlus size={16} aria-hidden="true" />Morgen</span>
          {ev.loading ? <Skeleton lines={1} label="Wird geladen" /> : (() => {
            const timed = tomorrowEv.find(e => !e.allDay), first = timed ?? tomorrowEv[0];
            return <>
              {first ? <span className="fo-tile__title">{timed ? `${timeOf(timed.startsAt!)} · ` : ""}{first.title}{tomorrowEv.length > 1 ? ` + ${tomorrowEv.length - 1} weitere` : ""}</span>
                : <span className="fo-tile__title">Keine Termine</span>}
              {children.some(c => c.dueTomorrow) && <span className="fo-tile__meta">Bis morgen fällig: {children.filter(c => c.dueTomorrow).map(c => `${c.name} ${c.dueTomorrow}`).join(", ")}</span>}
            </>;
          })()}
        </Link>
      </div>
    </div>
  );
}



/** Setup checklist, now in "Familie" and only while something is still open. */
function SetupSteps({ family }: { family: LiveFamily }) {
  const google = useConnections();
  const children = kids(family);
  const connected = google.items.length > 0;
  const steps = [
    { done: children.length > 0, title: "Kinder eintragen", href: "/einrichten?bearbeiten=1", Icon: Users },
    { done: adults(family).length > 1, title: "Partner einladen", href: "#live-invite", Icon: UserPlus },
    { done: connected, title: "Google Kalender verbinden", href: "#live-calendars", Icon: CalendarDays }
  ];
  if (google.loading || steps.every(x => x.done)) return null;
  return (
    <section aria-labelledby="live-start">
      <SectionHeading id="live-start" title="Noch einrichten" />
      <ol className="fo-live-steps">
        {steps.filter(x => !x.done).map(x => (
          <li key={x.title}><Link href={x.href}><x.Icon size={20} aria-hidden="true" /><span><strong>{x.title}</strong></span><StatusChip>Offen</StatusChip></Link></li>
        ))}
      </ol>
    </section>
  );
}

const CAL_DAYS = 60; // matches the Google sync window (60 days ahead)

function LiveCalendar({ family }: { family: LiveFamily }) {
  const google = useConnections();
  const range = useRange(CAL_DAYS);
  const ev = useEvents(range.from, range.to);
  useAutoSync(google.items, () => { google.reload(); ev.reload(); });
  const { tasks } = useTasks();
  const { colors } = useTaktColors(family.members);
  const [shown, setShown] = useState(14);
  const [picked, setPicked] = useState<string | null>(null);
  const oneOff = tasks.filter(t => !t.seriesId && t.dueOn && !t.done);
  // Daily repeating entries (e.g. "Plank") would fill every day: show them once above, not per day.
  const DAILY = new Set(["daily", "schooldays", "schoolnights"]);
  const everyDay = [...new Map(ev.events.filter(e => e.recurrence && DAILY.has(e.recurrence)).map(e => [e.seriesId ?? e.title, e])).values()];
  const all = byDay(ev.events.filter(e => !(e.recurrence && DAILY.has(e.recurrence))), range.day, CAL_DAYS).map(d => ({ ...d, tasks: oneOff.filter(t => t.dueOn === d.day) }));
  const busy = new Set(all.filter(d => d.events.length || d.tasks.length).map(d => d.day));
  const last = addDaysYmd(range.day, shown - 1);
  const list = picked ? all.filter(d => d.day === picked) : all.filter(d => d.day <= last && (d.day === range.day || busy.has(d.day)));
  const nameOf = (id: string) => family.members.find(m => m.personId === id)?.isMe ? "Du" : family.members.find(m => m.personId === id)?.name ?? "";
  return (
    <div className="fo-live">
      <Head eyebrow="Kalender" title="Was ansteht" text="Termine und Abgaben der nächsten zwei Monate" art="routines" />
      {ev.loading ? <Skeleton lines={4} label="Termine werden geladen" />
        : google.items.length === 0 && ev.events.length === 0 && oneOff.length === 0
          ? <EmptyState title="Der Kalender ist noch leer." action={<Link className="fo-button fo-button--secondary" href="/command/profil#live-calendars"><CalendarPlus size={16} aria-hidden="true" />Google Kalender verbinden</Link>}>
              Tippe unten auf „Eintragen“ und schreib zum Beispiel „Freitag 15 Uhr Schwimmen“. Oder verbinde deinen Google Kalender.
            </EmptyState>
          : <>
            <MonthPicker today={range.day} days={CAL_DAYS} busy={busy} picked={picked} onPick={d => setPicked(p => p === d ? null : d)} />
            {everyDay.length > 0 && <p className="fo-agenda__daily"><Repeat2 size={14} aria-hidden="true" />Wiederkehrend, nicht bei jedem Tag gezeigt: {everyDay.map(e => `${e.title} (${REPEAT_LABEL[e.recurrence as Repeat].toLowerCase()})`).join(", ")}</p>}
            {picked && <button type="button" className="fo-live-link" onClick={() => setPicked(null)}>Alle Tage zeigen</button>}
            {list.map(d => (
              <section key={d.day} className="fo-agenda" aria-label={dayLabel(d.day)}>
                <h3 className="fo-agenda__day">{d.day === range.day ? `Heute, ${dayLabel(d.day)}` : d.day === addDaysYmd(range.day, 1) ? `Morgen, ${dayLabel(d.day)}` : dayLabel(d.day)}</h3>
                {d.events.length === 0 && d.tasks.length === 0 && <p className="fo-live-small">Nichts eingetragen.</p>}
                <ul className="fo-agenda__list">
                  {d.events.map(e => <AgendaEvent key={e.id} e={e} family={family} colors={colors} />)}
                  {d.tasks.map(t => (
                    <li key={t.id} className="fo-agenda__row fo-agenda__row--task" style={{ ["--c" as string]: `var(--fo-person-${colors[t.childId] ?? "violet"})` } as React.CSSProperties}>
                      <span className="fo-agenda__time">{t.planEventId ? "Lernen" : "fällig"}</span><span className="fo-agenda__dot" aria-hidden="true" />
                      <span className="fo-agenda__title">{t.planEventId ? `${t.title.split(":")[0]}: ${stepLabel(t.title)}` : t.title}<small>{nameOf(t.childId)}</small></span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {!picked && shown < CAL_DAYS && <button type="button" className="fo-button fo-button--secondary" onClick={() => setShown(n => Math.min(CAL_DAYS, n + 14))}>Weitere zwei Wochen zeigen</button>}
          </>}
      {google.items.length > 0 && <p className="fo-live-small">Deine Google-Termine siehst nur du. Termine „für die ganze Familie“ sehen alle. Tägliche Routinen stehen unter Planung.</p>}
    </div>
  );
}

/** Month grid (Mo–So) for the next 60 days: a dot marks a day with entries; tap shows only that day. */
function MonthPicker({ today, days, busy, picked, onPick }: { today: string; days: number; busy: Set<string>; picked: string | null; onPick: (d: string) => void }) {
  const lastDay = addDaysYmd(today, days - 1);
  const months = [today.slice(0, 7)];
  for (let m = today.slice(0, 7); m < lastDay.slice(0, 7);) { const d = new Date(`${m}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); m = d.toISOString().slice(0, 7); months.push(m); }
  const [i, setI] = useState(0);
  const month = months[i];
  const first = new Date(`${month}-01T12:00:00Z`), lead = (first.getUTCDay() + 6) % 7;
  const len = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: len }, (_, k) => `${month}-${String(k + 1).padStart(2, "0")}`)];
  const title = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric", timeZone: "UTC" }).format(first);
  return (
    <div className="fo-month">
      <div className="fo-month__head">
        <button type="button" className="fo-live-icon" aria-label="Vorheriger Monat" disabled={i === 0} onClick={() => setI(i - 1)}><ChevronRight size={18} style={{ transform: "rotate(180deg)" }} aria-hidden="true" /></button>
        <strong>{title}</strong>
        <button type="button" className="fo-live-icon" aria-label="Nächster Monat" disabled={i === months.length - 1} onClick={() => setI(i + 1)}><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
      <div className="fo-month__grid" role="grid" aria-label={title}>
        {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map(w => <span key={w} className="fo-month__wd" aria-hidden="true">{w}</span>)}
        {cells.map((d, k) => d === null ? <span key={k} /> : (
          <button key={d} type="button" className="fo-month__day" disabled={d < today || d > lastDay}
            data-today={d === today} data-busy={busy.has(d)} aria-pressed={picked === d}
            aria-label={`${dayLabel(d)}${busy.has(d) ? ", Einträge" : ""}`} onClick={() => onPick(d)}>
            {Number(d.slice(8))}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One calm row; tap to see place, repeat and (if allowed) Bearbeiten/Löschen. */
function AgendaEvent({ e, family, colors }: { e: CalEvent; family: LiveFamily; colors: Record<string, PersonColor> }) {
  const meId = family.members.find(m => m.isMe)?.personId;
  const owner = family.members.find(m => m.personId === e.ownerId);
  const who = e.visibility === "family" ? "Familie" : e.visibility === "adults" ? "Eltern" : owner && !owner.isMe ? owner.name : "Du";
  const editable = e.source === "manual" && (e.ownerId === meId || owner?.role === "child");
  const c = e.visibility === "family" ? "var(--fo-interactive)" : `var(--fo-person-${colors[e.ownerId ?? ""] ?? "violet"})`;
  return (
    <li className="fo-agenda__row" style={{ ["--c" as string]: c } as React.CSSProperties}>
      <details>
        <summary>
          <span className="fo-agenda__time">{e.allDay ? "Ganztags" : timeOf(e.startsAt!)}</span><span className="fo-agenda__dot" aria-hidden="true" />
          <span className="fo-agenda__title">{e.title}<small>{who}{e.recurrence ? " · wiederholt sich" : ""}</small></span>
        </summary>
        <div className="fo-agenda__more">
          {!e.allDay && <p>{timeOf(e.startsAt!)}–{timeOf(e.endsAt!)} Uhr</p>}
          {e.recurrence && <p><Repeat2 size={14} aria-hidden="true" /> {REPEAT_LABEL[e.recurrence as Repeat]}</p>}
          {e.location && <p><MapPin size={14} aria-hidden="true" /> {e.location}</p>}
          {e.topic && <p className="fo-agenda__topic">{e.topic}</p>}
          {editable ? (
            <span className="fo-live-actions">
              <EditEventButton event={e} mine={e.ownerId === meId} />
              <DeleteButton title={e.title} series={!!e.seriesId} one={() => deleteEvent(e.id)} all={() => deleteEventSeries(e.seriesId!)} />
            </span>
          ) : <p className="fo-live-small">{e.source === "google" ? "Aus Google Kalender, dort ändern." : "Nur die Person, die ihn eingetragen hat, kann ihn ändern."}</p>}
        </div>
      </details>
    </li>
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


const dueText = (t: Task, today: string) => !t.dueOn ? "ohne Frist" : t.dueOn < today ? `überfällig (${dayLabel(t.dueOn)})` : t.dueOn === today ? "bis heute" : `bis ${dayLabel(t.dueOn)}`;

/** "Mia" / "Mia, selbst eingetragen" / "Bitte von Mia an dich". */
function taskWho(t: Task, family: LiveFamily): string {
  const name = (id: string | null) => family.members.find(m => m.personId === id)?.name ?? "";
  const forMe = family.members.find(m => m.personId === t.childId)?.isMe;
  if (t.byChild && forMe) return `Bitte von ${name(t.createdBy)} an dich`;
  if (t.byChild && t.createdBy === t.childId) return `${name(t.childId)}, selbst eingetragen`;
  return name(t.childId);
}

/**
 * Elterncoach (SPEC.md „Eltern“): a concrete, supportive suggestion for a child's explicit help request – built from
 * the task title only (no answers, no reflections). Support, not control.
 */

/** "Weitergeben an …": a grown-up hands a task on (0024). A native select: big targets on the iPhone, no extra dialog. */
function PassOn({ task, family }: { task: Task; family: LiveFamily }) {
  const [busy, setBusy] = useState(false);
  const others = family.members.filter(m => m.personId !== task.childId);
  if (!others.length) return null;
  return (
    <label className="fo-passon" title="Weitergeben">
      <ArrowRightLeft size={18} aria-hidden="true" />
      <span className="fo-sr-only">„{task.title}“ weitergeben an</span>
      <select value="" disabled={busy} onChange={e => {
        const to = e.target.value; if (!to) return;
        setBusy(true);
        void reassignTask(task.id, to).then(r => { setBusy(false); if (r.ok) announceChange(); });
      }}>
        <option value="">Weitergeben an …</option>
        {others.map(m => <option key={m.personId} value={m.personId}>{m.isMe ? "mich" : m.name}</option>)}
      </select>
    </label>
  );
}

function TaskList({ tasks, family }: { tasks: Task[]; family: LiveFamily }) {
  const today = berlinDate(new Date());
  return (
    <ul className="fo-live-tasks">
      {tasks.map(t => (
        <li key={t.id} data-done={t.done}>
          <label>
            <input type="checkbox" checked={t.done} onChange={e => { const d = e.target.checked; void setTaskDone(t.id, d).then(r => { if (r.ok) offerUndo(t.id, t.title, d); announceChange(); }); }} />
            <span><strong>{t.title}</strong><small>{taskWho(t, family)} · {t.done ? "erledigt" : dueText(t, today)}{t.recurrence ? ` · ${REPEAT_LABEL[t.recurrence as Repeat].toLowerCase()}` : ""}</small>
              {t.details && <span className="fo-task-details">{t.details}</span>}</span>
          </label>
          <span className="fo-live-actions">
            {family.members.some(m => m.personId === t.childId && m.role === "child") && <EditTaskButton task={t} />}
            <PassOn task={t} family={family} />
            <DeleteButton title={t.title} series={!!t.seriesId}
              one={() => deleteTask(t.id)} all={() => deleteTaskSeries(t.seriesId!)} />
          </span>
        </li>
      ))}
    </ul>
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

/**
 * Aufgaben (parents, Sprint 2): one child at a time. Today done (with time) and open, school by due date,
 * routines folded to one line per series (days adjustable), done this week, mood. Routine copies never flood it.
 */
function LivePlanning({ family }: { family: LiveFamily }) {
  // Children first, then the adults (own tasks and family tasks, migration 0023).
  const children = [...kids(family), ...adults(family).map(a => ({ ...a, name: a.isMe ? "Du" : a.name }))];
  const { loading, tasks } = useTasks();
  // ?kind=<person> comes from a name on the start page; it must win on every visit (the page can stay mounted).
  const asked = useSearchParams().get("kind");
  const [picked, setPicked] = useState<string | null>(asked);
  const [seen, setSeen] = useState(asked);
  if (asked !== seen) { setSeen(asked); setPicked(asked); }
  const child = children.find(c => c.personId === picked) ?? children[0];
  const day = berlinDate(new Date());
  if (!children.length) return (
    <div className="fo-live"><Head eyebrow="Aufgaben" title="Aufgaben" art="homework" />
      <EmptyState title="Noch keine Kinder eingetragen." action={<Link className="fo-button fo-button--primary" href="/einrichten?bearbeiten=1">Kinder eintragen</Link>} /></div>
  );
  const v = parentView(tasks.filter(t => t.childId === child.personId), day);
  return (
    <div className="fo-live">
      <Head eyebrow="Aufgaben" title={child.name} text="Was heute noch offen ist. Erledigtes findest du eingeklappt darunter." art="homework" />
      {children.length > 1 && (
        <div className="fo-live-segment" role="group" aria-label="Kind wählen">
          {children.map(c => <label key={c.personId}><input type="radio" name="plan-kid" checked={c.personId === child.personId} onChange={() => setPicked(c.personId)} /><span>{c.name}</span></label>)}
        </div>
      )}
      {loading ? <Skeleton lines={4} label="Aufgaben werden geladen" /> : <>
        <section aria-labelledby="pl-today">
          <SectionHeading id="pl-today" title={v.openToday.length ? `Heute noch offen · ${v.openToday.length}` : "Heute"} />
          {v.openToday.length ? <TaskList tasks={v.openToday} family={family} /> : <p className="fo-live-small">{v.doneToday.length ? "Alles für heute erledigt ✓" : "Heute steht nichts an."}</p>}
          {v.doneToday.length > 0 && (
            <details className="fo-kid-done">
              <summary><Check size={16} aria-hidden="true" />Heute erledigt ({v.doneToday.length})</summary>
              <ul className="fo-live-donelist">
                {v.doneToday.map(t => <li key={t.id}><Check size={16} aria-hidden="true" /><span>{t.title}</span><time>{t.doneAt ? clock(t.doneAt) : ""}</time></li>)}
              </ul>
            </details>
          )}
        </section>
        <section aria-labelledby="pl-school">
          <SectionHeading id="pl-school" title="Schule – kommt noch" />
          {v.school.length ? <TaskList tasks={v.school} family={family} /> : <p className="fo-live-small">Keine offenen Schulaufgaben.</p>}
        </section>
        {v.routines.length > 0 && (
          <section aria-labelledby="pl-routines">
            <SectionHeading id="pl-routines" title="Routinen" />
            <ul className="fo-live-routines">
              {v.routines.map(r => <RoutineRow key={r.series} r={r} />)}
            </ul>
          </section>
        )}
        {v.missed.length > 0 && (
          <details className="fo-kid-done">
            <summary>Nicht geschafft – letzte 7 Tage ({v.missed.length})</summary>
            <ul className="fo-live-donelist fo-live-missed">
              {v.missed.map(t => <li key={t.id}><X size={16} aria-hidden="true" /><span>{t.title}</span><time>{weekdayYmd(t.dueOn!)}</time></li>)}
            </ul>
            <p className="fo-live-small">Routinen fallen am nächsten Tag weg und kommen neu. Hausaufgaben bleiben offen, bis sie erledigt sind. Abends um 20:30 bekommt ihr eine Mitteilung, wenn etwas liegen geblieben ist.</p>
          </details>
        )}
        <MoodSummary child={child.personId} name={child.name} />
        {v.doneWeek.length > 0 && (
          <details className="fo-kid-done">
            <summary><Check size={16} aria-hidden="true" />Diese Woche erledigt ({v.doneWeek.length})</summary>
            <ul className="fo-live-donelist">
              {v.doneWeek.map(t => <li key={t.id}><Check size={16} aria-hidden="true" /><span>{t.title}</span><time>{t.doneAt ? `${weekday(t.doneAt)} ${clock(t.doneAt)}` : ""}</time></li>)}
            </ul>
          </details>
        )}
      </>}
    </div>
  );
}

const clock = (iso: string) => new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" }).format(new Date(iso));
const weekday = (iso: string) => new Intl.DateTimeFormat("de-DE", { weekday: "short", timeZone: "Europe/Berlin" }).format(new Date(iso));

/** One routine series: today's status, this week, days (täglich / So–Do / Mo–Fr), or mark as school. */
function RoutineRow({ r }: { r: ReturnType<typeof parentView>["routines"][number] }) {
  const [busy, setBusy] = useState(false);
  const run = (p: Promise<unknown>) => { setBusy(true); void p.then(() => { setBusy(false); announceChange(); }); };
  const status = r.today ? (r.today.done ? `heute ✓${r.today.doneAt ? ` ${clock(r.today.doneAt)}` : ""}` : "heute offen") : "heute frei";
  return (
    <li>
      <span className="fo-live-routines__main"><strong>{r.title}</strong><small>{RULE_LABEL[r.rule] ?? r.rule} · {status} · Woche {r.weekDone}/{r.weekTotal}</small></span>
      {["daily", "schoolnights", "schooldays"].includes(r.rule) && (
        <select aria-label={`Tage für ${r.title}`} value={r.rule} disabled={busy}
          onChange={e => run(setSeriesDays(r.series, e.target.value as "daily" | "schoolnights" | "schooldays"))}>
          <option value="daily">Jeden Tag</option><option value="schoolnights">So–Do (Schulabende)</option><option value="schooldays">Mo–Fr (Schultage)</option>
        </select>
      )}
      <button type="button" className="fo-live-routines__kind" disabled={busy} onClick={() => run(setTaskKind(r.sample.id, "school", true))}>Ist Schule</button>
    </li>
  );
}

/** Mood of the last days (Gefühlsbarometer). Texts only where the child shared them. */
function MoodSummary({ child, name }: { child: string; name: string }) {
  const moods = useChildMoods(child, 7);
  if (!moods.length) return null;
  const shared = moods.find(m => m.shared && (m.went_well || m.do_better || m.thoughts));
  return (
    <section aria-labelledby="pl-mood">
      <SectionHeading id="pl-mood" title="Stimmung" action={<Link className="fo-live-link" href="/command/stimmung">Verlauf ›</Link>} />
      <p className="fo-live-mood" aria-label={`Stimmung der letzten Tage von ${name}`}>
        {moods.slice().reverse().map(m => <span key={m.day} title={weekdayYmd(m.day)}>{moodFace(m.mood)}<small>{weekdayYmd(m.day)}</small></span>)}
      </p>
      {shared && (
        <blockquote className="fo-live-small fo-live-moodnote">
          {name} hat mit euch geteilt ({weekdayYmd(shared.day)}):
          {shared.went_well && <><br />Lief gut: {shared.went_well}</>}
          {shared.do_better && <><br />Besser machen: {shared.do_better}</>}
          {shared.thoughts && <><br />Gedanken: {shared.thoughts}</>}
        </blockquote>
      )}
    </section>
  );
}
const weekdayYmd = (ymd: string) => new Intl.DateTimeFormat("de-DE", { weekday: "short", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));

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
/**
 * Familie = settings, ordered like iOS Settings (Sprint 2 feedback): groups with an icon, a one-line status and the
 * details folded away. A link with #… (e.g. #belohnungen, #live-calendars) opens and scrolls to its group.
 */
function LiveProfile({ family, email, signOut }: { family: LiveFamily; email: string; signOut: () => Promise<void> }) {
  const google = useConnections();
  const kidNames = kids(family).map(k => k.name).join(", ") || "noch keine";
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    const el = id ? document.getElementById(id) : null;
    const group = el?.closest("details");
    if (group) { group.open = true; requestAnimationFrame(() => el!.scrollIntoView({ block: "start" })); }
  }, []);
  return (
    <div className="fo-live">
      <Head eyebrow="Familie" title={family.familyName} text="Einstellungen – tippe auf einen Bereich." art="connect" />
      <SetupSteps family={family} />
      <div className="fo-settings">
        <p className="fo-settings__label">Familie</p>
        <SettingsGroup id="live-kids" icon={<Users size={20} aria-hidden="true" />} title="Kinder" status={kidNames}>
          <MemberList members={kids(family)} />
          <Link className="fo-live-link" href="/einrichten?bearbeiten=1">Kind hinzufügen oder umbenennen</Link>
          <h3 className="fo-live-subhead">Geräte der Kinder</h3>
          <DeviceTickets family={family} />
          <h3 className="fo-live-subhead">Schule (beste.schule)</h3>
          <BesteLive family={family} />
        </SettingsGroup>
        <SettingsGroup id="live-adults" icon={<UserPlus size={20} aria-hidden="true" />} title="Erwachsene & Einladen" status={adults(family).length > 1 ? "Ihr plant zu zweit" : "Partner noch nicht dabei"}>
          <MemberList members={adults(family)} />
          <PartnerInvite family={family} />
        </SettingsGroup>
        <SettingsGroup id="live-shares" icon={<Share2 size={20} aria-hidden="true" />} title="Weitere Bezugspersonen" status="Patchwork, Großeltern – nur das Kind">
          <ChildShares family={family} />
        </SettingsGroup>
        <p className="fo-settings__label">Im Alltag</p>
        <SettingsGroup id="g-farben" icon={<Palette size={20} aria-hidden="true" />} title="Farben im Familien-Takt" status="Jede Person ihre eigene Farbe">
          <FamilyTaktColors family={family} />
        </SettingsGroup>
        <SettingsGroup id="g-belohnungen" icon={<Gift size={20} aria-hidden="true" />} title="Belohnungen" status="Sterne und Wunschziele">
          <RewardsAdmin family={family} />
        </SettingsGroup>
        <SettingsGroup id="live-calendars" icon={<CalendarDays size={20} aria-hidden="true" />} title="Kalender" status={google.items.length ? `Google verbunden: ${google.items.map(c => c.account).join(", ")}` : "Google Kalender verbinden"}>
          <p className="fo-live-small">Verbinde Google Kalender und wähle, wer welchen Kalender sieht.</p>
          <GoogleLive />
        </SettingsGroup>
        <SettingsGroup id="erinnerungen" icon={<Bell size={20} aria-hidden="true" />} title="Mitteilungen" status="Abend-Übersicht 17:30, nicht geschafft 20:30">
          <PushSettings />
        </SettingsGroup>
        <p className="fo-settings__label">Konto</p>
        <SettingsGroup id="konto" icon={<LogOut size={20} aria-hidden="true" />} title="Konto" status={email}>
          <p className="fo-live-small">Angemeldet als {email}</p>
          <ActionButton tone="quiet" onClick={() => void signOut()}><LogOut size={16} aria-hidden="true" />Abmelden</ActionButton>
        </SettingsGroup>
      </div>
    </div>
  );
}

function SettingsGroup({ id, icon, title, status, children }: { id: string; icon: ReactNode; title: string; status: string; children: ReactNode }) {
  return (
    <details className="fo-settings__group" id={id}>
      <summary>
        <span className="fo-settings__icon">{icon}</span>
        <span className="fo-settings__text"><strong>{title}</strong><small>{status}</small></span>
        <ChevronRight className="fo-settings__chev" size={18} aria-hidden="true" />
      </summary>
      <div className="fo-settings__body">{children}</div>
    </details>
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
