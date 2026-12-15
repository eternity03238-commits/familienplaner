/**
 * Parents' view of one child's tasks (pure): today done (with time) / open, school by due date, routines folded to
 * one line per series, done this week. Routine occurrences never flood the list.
 */
import type { KidTask } from "./kid-plan.ts";

export interface PTask extends KidTask { doneAt?: string | null; seriesId: string | null; recurrence?: string | null }
export const RULE_LABEL: Record<string, string> = { daily: "täglich", schoolnights: "So–Do", schooldays: "Mo–Fr", weekly: "wöchentlich", biweekly: "alle 2 Wochen", monthly: "monatlich" };
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function parentView<T extends PTask>(tasks: T[], today: string) {
  // Every repeating task (also a daily school one like "Englisch lernen") is one line under Routinen, never one per day.
  const isRoutine = (t: T) => !!t.seriesId;
  const todayAll = tasks.filter(t => t.dueOn !== null && t.dueOn <= today && (!t.done || (t.doneAt ?? "").slice(0, 10) >= today || t.dueOn === today));
  const doneToday = todayAll.filter(t => t.done).sort((a, b) => (a.doneAt ?? "").localeCompare(b.doneAt ?? ""));
  // Missed routine copies are not "open today" – they are listed under "nicht geschafft" instead.
  const openToday = todayAll.filter(t => !t.done && (t.dueOn === today || !isRoutine(t)));
  const missed = tasks.filter(t => !t.done && t.dueOn !== null && t.dueOn < today && t.dueOn > addDays(today, -8))
    .sort((a, b) => b.dueOn!.localeCompare(a.dueOn!) || a.title.localeCompare(b.title));
  const school = tasks.filter(t => !t.done && !isRoutine(t) && (t.dueOn === null || t.dueOn > today))
    .sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999"));
  const bySeries = new Map<string, T[]>();
  for (const t of tasks) if (isRoutine(t)) bySeries.set(t.seriesId!, [...(bySeries.get(t.seriesId!) ?? []), t]);
  const routines = [...bySeries.entries()].map(([series, list]) => {
    const todayOne = list.find(t => t.dueOn === today) ?? null;
    const week = list.filter(t => t.dueOn !== null && t.dueOn > addDays(today, -7) && t.dueOn <= today);
    return { series, title: list[0].title, rule: list[0].recurrence ?? "daily", today: todayOne, weekDone: week.filter(t => t.done).length, weekTotal: week.length, sample: list[0] };
  }).sort((a, b) => a.title.localeCompare(b.title));
  const doneWeek = tasks.filter(t => t.done && t.doneAt && t.doneAt.slice(0, 10) > addDays(today, -7)).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));
  return { doneToday, openToday, school, routines, doneWeek, missed };
}
