/**
 * What a child sees on "Mein Tag" (pure, no IO):
 * - today: open tasks due today or earlier (overdue first) and undated ones the parents marked for today are not a thing,
 *   so undated tasks wait in "ahead" ("wenn du Zeit hast").
 * - ahead: shown only when today is done — open tasks for later days that can be done early. Repeating tasks
 *   (e.g. "Ranzen packen", "Vokabeln täglich") belong to their own day and are left out.
 * - done: finished tasks of the last 7 days, newest first, for the folded "Erledigt" list.
 */
export interface KidTask { id: string; title: string; dueOn: string | null; done: boolean; seriesId: string | null }

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export function planKidDay<T extends KidTask>(tasks: T[], today: string) {
  const open = tasks.filter(t => !t.done);
  const todayOpen = open.filter(t => t.dueOn !== null && t.dueOn <= today).sort((a, b) => a.dueOn!.localeCompare(b.dueOn!) || a.title.localeCompare(b.title));
  const doneToday = tasks.filter(t => t.done && t.dueOn !== null && t.dueOn <= today && t.dueOn >= addDays(today, -1));
  const ahead = open.filter(t => t.seriesId === null && (t.dueOn === null || t.dueOn > today))
    .sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999")).slice(0, 5);
  const done = tasks.filter(t => t.done && (t.dueOn === null || t.dueOn >= addDays(today, -7)))
    .sort((a, b) => (b.dueOn ?? "").localeCompare(a.dueOn ?? "")).slice(0, 20);
  return { today: todayOpen, total: todayOpen.length + doneToday.length, doneCount: doneToday.length, ahead, done, allDone: todayOpen.length === 0 };
}
