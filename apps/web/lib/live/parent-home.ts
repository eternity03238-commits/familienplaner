/**
 * Eltern-Startseite („Familien-Cockpit“): beantwortet in dieser Reihenfolge
 *   1. Wie steht jeder? (ein Satz + eine Karte pro Person)
 *   2. Wo werde ich gebraucht? (nur Dinge mit einer Handlung)
 *   3. Was kommt diese Woche? (7 Tage, Tests markiert)
 * und richtet sich nach der Tageszeit (Morgen / Nachmittag / Abendcheck ab 18 Uhr). Rein, ohne IO – getestet.
 */
import { planKidDay, studyPlans, type KidTask } from "./kid-plan.ts";

export interface HomeTask extends KidTask { childId: string; createdBy: string | null; byChild: boolean }
export interface HomeMember { personId: string; name: string; role: "adult" | "guardian" | "child"; isMe: boolean }
export interface HomeGoal { id: string; child_person_id: string | null; title: string; status: string }
export type DayPart = "morning" | "afternoon" | "evening";

/** Hour 0–23 in Berlin (formatToParts: "de-DE" would give "12 Uhr", which is not a number). */
export const berlinHour = (ms: number) => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Berlin" })
  .formatToParts(new Date(ms)).find(p => p.type === "hour")?.value ?? 12) % 24;
export const dayPart = (hour: number): DayPart => (!Number.isFinite(hour) ? "afternoon" : hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening");
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const HELP = "Hilfe bei: ";
const testWord = (stepTitle: string | undefined) => (stepTitle?.includes("-Test") ? "Test" : "Arbeit");
const whenWord = (day: string, today: string) => (day === today ? "heute" : day === addDays(today, 1) ? "morgen" : day === addDays(today, 2) ? "übermorgen" : null);

export interface PersonCard {
  id: string; name: string; isChild: boolean; done: number; total: number;
  /** One line: the most important thing of the day for this person. */
  note: string;
  /** Short attention mark, or null. */
  flag: { text: string; tone: "help" | "late" | "ask" } | null;
  href: string;
}
export interface Need { id: string; kind: "help" | "request" | "goal" | "late" | "evening"; text: string; who: string | null; taskId?: string; href?: string; tip?: string }
export interface WeekDay { day: string; tests: { who: string; label: string }[]; due: { who: string; title: string }[]; dueCount: number }

export function parentHome({ members, tasks, goals = [], today, hour }: { members: HomeMember[]; tasks: HomeTask[]; goals?: HomeGoal[]; today: string; hour: number }) {
  const part = dayPart(hour);
  const me = members.find(m => m.isMe) ?? null;
  const kids = members.filter(m => m.role === "child");
  const grown = members.filter(m => m.role !== "child").sort((a, b) => Number(b.isMe) - Number(a.isMe));
  const nameOf = (id: string | null) => members.find(m => m.personId === id)?.name ?? null;
  const tomorrow = addDays(today, 1);
  const late = (t: HomeTask) => !t.done && !t.seriesId && t.dueOn !== null && t.dueOn < today;
  const helpOpen = (t: HomeTask) => !t.done && t.byChild && t.title.startsWith(HELP);

  const persons: PersonCard[] = [...kids, ...grown].map(m => {
    const mine = tasks.filter(t => t.childId === m.personId);
    const d = planKidDay(mine, today);
    const isChild = m.role === "child";
    const exam = isChild ? studyPlans(mine, today).find(p => whenWord(p.testDay, today)) : undefined;
    const lateN = mine.filter(late).length;
    const help = isChild ? tasks.find(t => helpOpen(t) && t.createdBy === m.personId) : undefined;
    const asks = !isChild ? mine.filter(t => !t.done && t.byChild).length : 0;
    const note = exam ? `${exam.subject}-${testWord(exam.steps[0]?.title)} ${whenWord(exam.testDay, today)}`
      : d.total === 0 ? "Heute frei"
      : d.allDone ? "Alles geschafft"
      : d.today[0]?.title ?? "";
    const flag: PersonCard["flag"] = help ? { text: "braucht Hilfe", tone: "help" }
      : lateN ? { text: `${lateN} liegen geblieben`, tone: "late" }
      : asks ? { text: asks === 1 ? "1 Bitte offen" : `${asks} Bitten offen`, tone: "ask" }
      : null;
    return { id: m.personId, name: m.isMe ? "Du" : m.name, isChild, done: d.doneCount, total: d.total, note, flag, href: `/command/planung?kind=${m.personId}` };
  });

  const needs: Need[] = [];
  for (const t of tasks.filter(t => helpOpen(t) && (!me || t.childId === me.personId)))
    needs.push({ id: `help-${t.id}`, kind: "help", text: `${nameOf(t.createdBy) ?? "Ein Kind"} braucht Hilfe bei ${t.title.slice(HELP.length)}`, who: nameOf(t.createdBy), taskId: t.id, tip: t.title.slice(HELP.length) });
  for (const t of tasks.filter(t => !t.done && t.byChild && !t.title.startsWith(HELP) && me && t.childId === me.personId))
    needs.push({ id: `ask-${t.id}`, kind: "request", text: `${nameOf(t.createdBy) ?? "Ein Kind"} bittet: ${t.title}`, who: nameOf(t.createdBy), taskId: t.id });
  for (const g of goals.filter(g => g.status === "redeem_requested" || g.status === "proposed"))
    needs.push({ id: `goal-${g.id}`, kind: "goal", who: nameOf(g.child_person_id),
      text: g.status === "redeem_requested" ? `${nameOf(g.child_person_id) ?? "Ihr"} möchte „${g.title}“ einlösen` : `Neuer Wunsch${nameOf(g.child_person_id) ? ` von ${nameOf(g.child_person_id)}` : ""}: „${g.title}“`,
      href: "/command/profil#g-belohnungen" });
  for (const k of kids) {
    const n = tasks.filter(t => t.childId === k.personId && late(t)).length;
    if (n) needs.push({ id: `late-${k.personId}`, kind: "late", who: k.name, text: `${k.name}: ${n === 1 ? "1 Aufgabe" : `${n} Aufgaben`} überfällig`, href: `/command/planung?kind=${k.personId}` });
  }
  if (part === "evening") for (const p of persons.filter(p => p.isChild && p.total > p.done)) {
    const n = p.total - p.done;
    if (!needs.some(x => x.id === `late-${p.id}`)) needs.push({ id: `eve-${p.id}`, kind: "evening", who: p.name, text: `${p.name}: heute noch ${n === 1 ? "1 Aufgabe" : `${n} Aufgaben`} offen`, href: p.href });
  }

  const week: WeekDay[] = Array.from({ length: 7 }, (_, i) => addDays(today, i)).map(day => {
    const tests = kids.flatMap(k => studyPlans(tasks.filter(t => t.childId === k.personId), today).filter(p => p.testDay === day)
      .map(p => ({ who: k.name, label: `${p.subject}-${testWord(p.steps[0]?.title)}` })));
    const due = tasks.filter(t => !t.done && !t.seriesId && !t.planEventId && !t.parentTaskId && t.dueOn === day && kids.some(k => k.personId === t.childId))
      .map(t => ({ who: nameOf(t.childId) ?? "", title: t.title }));
    return { day, tests, due, dueCount: due.length };
  });

  // One sentence that tells how the day looks.
  const open = persons.reduce((n, p) => n + Math.max(0, p.total - p.done), 0);
  const finished = persons.filter(p => p.isChild && p.total > 0 && p.total === p.done).map(p => p.name);
  const helpers = needs.filter(n => n.kind === "help").map(n => n.who).filter((x): x is string => !!x);
  const tomorrowTests = week[1].tests;
  const headline = part === "evening"
    ? (open === 0 ? "Abendcheck: alles geschafft." : `Abendcheck: ${open === 1 ? "1 Aufgabe" : `${open} Aufgaben`} offen.`)
    : open === 0 ? "Alle im Takt." : part === "morning" ? `Heute ${open === 1 ? "steht 1 Aufgabe" : `stehen ${open} Aufgaben`} an.` : `Noch ${open === 1 ? "1 Aufgabe" : `${open} Aufgaben`} heute.`;
  const bits: string[] = [];
  if (finished.length) bits.push(`${joinNames(finished)} ${finished.length === 1 ? "ist" : "sind"} fertig.`);
  if (helpers.length) bits.push(`${joinNames([...new Set(helpers)])} ${new Set(helpers).size === 1 ? "braucht" : "brauchen"} dich.`);
  else if (needs.length) bits.push(needs.length === 1 ? "Eine Sache braucht dich." : `${needs.length} Dinge brauchen dich.`);
  if (part !== "morning" && tomorrowTests.length) bits.push(`Morgen: ${tomorrowTests.map(t => `${t.label} (${t.who})`).join(", ")}.`);
  if (part === "morning" && week[0].tests.length) bits.push(`Heute: ${week[0].tests.map(t => `${t.label} (${t.who})`).join(", ")}.`);
  const dueTomorrow = tasks.filter(t => !t.done && t.dueOn === tomorrow && kids.some(k => k.personId === t.childId) && !t.seriesId).length;
  if (part === "evening" && dueTomorrow) bits.push(`Bis morgen fällig: ${dueTomorrow}.`);
  return { part, headline, sub: bits.join(" ") || (open === 0 ? "Genießt die Zeit." : ""), persons, needs, week };
}

function joinNames(n: string[]) { return n.length <= 1 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} und ${n[n.length - 1]}`; }
