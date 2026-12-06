/** Lernen für Eltern (migration 0030): row shape of learning_overview() and the weekly load – pure, no IO. */
const berlinDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export interface JourneyRow {
  child_person_id: string; task_id: string; task_title: string; due_on: string | null; method_id: string; state: string;
  steps_total: number; steps_done: number; steps_skipped: number; checked_correct: number; checked_total: number;
  asked_parent: boolean; active_minutes: number; started_at: string | null; completed_at: string | null; updated_at: string;
}

export const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Monday (Berlin) of the week that contains `today`. */
export function weekStart(today: string) { const wd = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7; return addDays(today, -wd); }

/** Weekly load per child – pure, tested. */
export function weekLoad(rows: JourneyRow[], child: string, today: string, planned: { id: string }[] = []) {
  const mon = weekStart(today), in7 = addDays(today, 7);
  const mine = rows.filter(r => r.child_person_id === child);
  const thisWeek = mine.filter(r => berlinDate(new Date(r.updated_at)) >= mon);
  return {
    minutes: thisWeek.reduce((s, r) => s + r.active_minutes, 0),
    steps: thisWeek.reduce((s, r) => s + r.steps_done, 0),
    // Upcoming = open journeys due within 7 days plus planned sessions (study steps, project stages, reviews), each task once.
    deadlines: new Set([...mine.filter(r => r.due_on && r.due_on >= today && r.due_on <= in7 && r.state !== "completed" && r.state !== "cancelled").map(r => r.task_id), ...planned.map(t => t.id)]).size,
  };
}


/** Planned learning sessions for one child in the next 7 days: study-plan steps, project stages and accepted reviews. */
export function plannedSessions<T extends { childId: string; title: string; dueOn: string | null; done: boolean; planEventId?: string | null; parentTaskId?: string | null }>(tasks: T[], child: string, today: string): T[] {
  const in7 = addDays(today, 7);
  return tasks.filter(t => t.childId === child && !t.done && !!t.dueOn && t.dueOn >= today && t.dueOn <= in7
    && (!!t.planEventId || !!t.parentTaskId || /^Wiederholen: /.test(t.title)))
    .sort((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? ""));
}
