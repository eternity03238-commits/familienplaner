/**
 * What a child sees on "Mein Tag" (pure, no IO):
 * - today: open tasks due today or earlier (overdue first) and undated ones the parents marked for today are not a thing,
 *   so undated tasks wait in "ahead" ("wenn du Zeit hast").
 * - ahead: shown only when today is done — open tasks for later days that can be done early. Repeating tasks
 *   (e.g. "Ranzen packen", "Vokabeln täglich") belong to their own day and are left out.
 * - done: finished tasks of the last 7 days, newest first, for the folded "Erledigt" list.
 */
export interface KidTask { id: string; title: string; dueOn: string | null; done: boolean; seriesId: string | null; planEventId?: string | null; subject?: string | null; parentTaskId?: string | null; source?: string; kind?: string | null }

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// Any copy of a repeating task ("Dehnübungen", but also a daily "Englisch lernen") belongs to its own day only.
const isRoutineCopy = (t: KidTask) => !!t.seriesId;

export function planKidDay<T extends KidTask>(tasks: T[], today: string) {
  const open = tasks.filter(t => !t.done);
  // Routines (series copies) count only on their own day – a missed "Dehnübungen" is not carried over, it comes
  // back tomorrow anyway. Homework and study steps stay until they are done.
  const todayOpen = open.filter(t => t.dueOn !== null && (t.dueOn === today || (t.dueOn < today && !isRoutineCopy(t)))).sort((a, b) => Number(!!a.seriesId) - Number(!!b.seriesId) || a.dueOn!.localeCompare(b.dueOn!) || a.title.localeCompare(b.title));
  // The count ("3 von 5 geschafft") is only today's own tasks – overdue ones are listed but never inflate the
  // number, and yesterday's ticks don't count again. A child should see a day it can finish (7.12.2026).
  const doneToday = tasks.filter(t => t.done && t.dueOn === today);
  const openToday = todayOpen.filter(t => t.dueOn === today);
  const late = todayOpen.filter(t => t.dueOn! < today);
  // Study and project steps are shown on their own cards, not again here.
  const ahead = open.filter(t => t.seriesId === null && !t.planEventId && !t.parentTaskId && (t.dueOn === null || t.dueOn > today))
    .sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999")).slice(0, 5);
  const done = tasks.filter(t => t.done && (t.dueOn === null || t.dueOn >= addDays(today, -7)))
    .sort((a, b) => (b.dueOn ?? "").localeCompare(a.dueOn ?? "")).slice(0, 20);
  return { today: todayOpen, open: openToday.length, late, total: openToday.length + doneToday.length, doneCount: doneToday.length, ahead, done, allDone: todayOpen.length === 0 };
}

/**
 * Learning plans (one per class test): its steps, how many are done, the next open step and the test day.
 * The last step is always planned for the day before the test (migration 0014), so test day = last step + 1.
 */
export function studyPlans<T extends KidTask>(tasks: T[], today: string) {
  const byEvent = new Map<string, T[]>();
  for (const t of tasks) if (t.planEventId && t.dueOn) byEvent.set(t.planEventId, [...(byEvent.get(t.planEventId) ?? []), t]);
  return [...byEvent.entries()].map(([eventId, steps]) => {
    steps.sort((a, b) => a.dueOn!.localeCompare(b.dueOn!) || a.title.localeCompare(b.title));
    const testDay = addDays(steps[steps.length - 1].dueOn!, 1);
    const subject = steps[0].subject ?? steps[0].title.split("-Arbeit")[0];
    return { eventId, subject, testDay, steps, done: steps.filter(s => s.done).length, next: steps.find(s => !s.done) ?? null };
  }).filter(p => p.testDay >= today).sort((a, b) => a.testDay.localeCompare(b.testDay));
}

/** "Mathematik-Arbeit: Üben Teil 2" → "Üben Teil 2". */
export const stepLabel = (title: string) => title.includes(": ") ? title.slice(title.indexOf(": ") + 2) : title;

const SCHOOL_WORDS = /\b(mathe|deutsch|englisch|französisch|latein|bio|biologie|geschichte|geo|geografie|erdkunde|nat|physik|chemie|ethik|reli|religion|musik|kunst|informatik|hausaufgabe|vokabeln|arbeitsblatt|referat|lesen|seite|s\.\s?\d|nr\.?\s?\d|aufgabe\s?\d|klassenarbeit|test)\b/i;
/**
 * Schule vs. Missionen (Sprint 2, A2): school = anything with a deadline from school (beste.schule, learning plan,
 * project step, a subject or a school word in the title); everything else is a mission (routines like
 * "Ranzen packen", repeating chores, extras from the parents).
 */
export function isSchool(t: KidTask & { source?: string }): boolean {
  if (t.kind === "school") return true;
  if (t.kind === "routine") return false;
  if (t.planEventId || t.parentTaskId || t.subject) return true;
  if (t.source === "beste_schule" || t.source === "learning_plan" || t.source === "project_step") return true;
  if (t.seriesId) return false;
  return SCHOOL_WORDS.test(t.title);
}

/**
 * Schule page: open homework first (by due date), then each repeating school task ONCE (today's copy, else the
 * next one) at the end – "Englisch lernen täglich" is one line, not one per day.
 */
export function schoolList<T extends KidTask>(open: T[], today: string): T[] {
  const single = open.filter(t => !t.seriesId).sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999"));
  const bySeries = new Map<string, T>();
  for (const t of open.filter(t => t.seriesId && t.dueOn !== null && t.dueOn >= today).sort((a, b) => a.dueOn!.localeCompare(b.dueOn!)))
    if (!bySeries.has(t.seriesId!)) bySeries.set(t.seriesId!, t);
  return [...single, ...[...bySeries.values()].sort((a, b) => a.title.localeCompare(b.title))];
}
