/**
 * Abzeichen (display only, computed from the child's own tasks; no rights, no DB). Praise effort, never compare.
 * Learning plan: every step of one plan done. Project: every step of one project done. Ranzen: a backpack routine
 * ticked off on 5 different days.
 */
import type { RewardArt } from "../art/paths.ts";

export interface BadgeTask { title: string; done: boolean; doneAt?: string | null; dueOn?: string | null; seriesId?: string | null; planEventId?: string | null; parentTaskId?: string | null }
export interface Badge { id: string; art: RewardArt; title: string; how: string; earned: boolean }

const allDone = (groups: Map<string, BadgeTask[]>) => [...groups.values()].some(g => g.length > 0 && g.every(t => t.done));
function groupBy(tasks: BadgeTask[], key: (t: BadgeTask) => string | null | undefined) {
  const m = new Map<string, BadgeTask[]>();
  for (const t of tasks) { const k = key(t); if (k) m.set(k, [...(m.get(k) ?? []), t]); }
  return m;
}

export function badgesFor(tasks: BadgeTask[]): Badge[] {
  const backpackDays = new Set(tasks.filter(t => t.done && /ranzen|schultasche/i.test(t.title)).map(t => (t.doneAt ?? t.dueOn ?? "").slice(0, 10)).filter(Boolean));
  return [
    { id: "plan", art: "badge-learning-plan", title: "Gut vorbereitet", how: "Alle Schritte eines Lernplans erledigen", earned: allDone(groupBy(tasks, t => t.planEventId)) },
    { id: "project", art: "badge-project", title: "Projekt geschafft", how: "Alle Schritte eines Projekts erledigen", earned: allDone(groupBy(tasks, t => t.parentTaskId)) },
    { id: "backpack", art: "badge-backpack", title: "Ranzen-Profi", how: "An 5 Tagen den Ranzen packen", earned: backpackDays.size >= 5 },
  ];
}

/** Picture for a wish goal: an outing, something with the whole family, or a present (default). */
export function goalArt(title: string, forFamily: boolean, reached: boolean): RewardArt {
  if (reached) return "goal-reached";
  if (/kino|film|zoo|ausflug|park|schwimm|bad|museum|trampolin|klettern|freizeit|konzert|übernacht/i.test(title)) return "goal-experience";
  if (forFamily || /pizza|essen|eis|spieleabend|spiel|picknick|backen|kochen|familie/i.test(title)) return "goal-family";
  return "goal-wish";
}
