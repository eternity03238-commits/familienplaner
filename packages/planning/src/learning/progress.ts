/**
 * Lernentwicklung (SPEC: Kompetenztreppe Entdecken/Verstehen/Üben/Sicher anwenden, je Methode separat) and Erfolge
 * (collectible objects for real milestones, no penalties). Pure: works on journey records the device or the server
 * stored. Evidence only from what was observed – finished journeys, on how many different days, whether the last one
 * needed a grown-up, checked results. Self-assessment is never evidence. No percentages: always "x von y".
 */
import type { TaskType } from "./routing.ts";

export interface JourneyRecord {
  taskId: string;
  methodId: string;
  state: string;
  /** Berlin day (YYYY-MM-DD) of the last change. */
  day: string;
  askedParent: boolean;
  checkedCorrect: number;
  checkedTotal: number;
}

export type Stage = 0 | 1 | 2 | 3 | 4;
export const STAGES: { stage: Exclude<Stage, 0>; label: string; text: string }[] = [
  { stage: 1, label: "Entdecken", text: "Du hast die Methode ausprobiert." },
  { stage: 2, label: "Verstehen", text: "Du hast sie einmal ganz durchgezogen." },
  { stage: 3, label: "Üben", text: "Du nutzt sie an verschiedenen Tagen." },
  { stage: 4, label: "Sicher anwenden", text: "Du nutzt sie über Wochen und schaffst es allein." },
];

const span = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Stage of one method from the child's own records (other methods are ignored). */
export function methodStage(records: JourneyRecord[], methodId: string): { stage: Stage; completed: number; days: number } {
  const mine = records.filter(r => r.methodId === methodId);
  if (!mine.length) return { stage: 0, completed: 0, days: 0 };
  const done = mine.filter(r => r.state === "completed").sort((a, b) => a.day.localeCompare(b.day));
  const days = new Set(done.map(r => r.day)).size;
  const last = done[done.length - 1];
  let stage: Stage = 1;
  if (done.length >= 1) stage = 2;
  if (done.length >= 2 && days >= 2) stage = 3;
  if (stage === 3 && done.length >= 3 && days >= 3 && span(done[0].day, last.day) >= 7 && !last.askedParent
      && (last.checkedTotal === 0 || last.checkedCorrect === last.checkedTotal)) stage = 4;
  return { stage, completed: done.length, days };
}

/** How many used methods stand on each step of the stair (index 1..4). */
export function stairCounts(records: JourneyRecord[]): Record<Exclude<Stage, 0>, number> {
  const out = { 1: 0, 2: 0, 3: 0, 4: 0 } as Record<Exclude<Stage, 0>, number>;
  for (const id of new Set(records.map(r => r.methodId))) { const s = methodStage(records, id).stage; if (s) out[s as Exclude<Stage, 0>]++; }
  return out;
}

export type AchievementId = "effort" | "prepared" | "project";
export interface Achievement { id: AchievementId; title: string; earned: boolean; how: string; progress: string | null }

const TEST_TYPES: TaskType[] = ["exam", "vocabulary", "dictation", "formulas", "poem"];
export const EFFORT_GOAL = 5;

/** Three collectible milestones; `tasks` gives type and deadline of the tasks the records belong to. */
export function achievements(records: JourneyRecord[], tasks: Map<string, { type: TaskType; dueOn: string | null }>): Achievement[] {
  const done = records.filter(r => r.state === "completed");
  const prepared = done.some(r => { const t = tasks.get(r.taskId); return !!t && TEST_TYPES.includes(t.type) && (!t.dueOn || r.day < t.dueOn); });
  const project = done.some(r => r.methodId === "project-plan" || ["project", "presentation"].includes(tasks.get(r.taskId)?.type ?? ""));
  return [
    { id: "effort", title: "Drangeblieben", earned: done.length >= EFFORT_GOAL, how: `${EFFORT_GOAL} Lernwege ganz geschafft.`, progress: done.length >= EFFORT_GOAL ? null : `${done.length} von ${EFFORT_GOAL}` },
    { id: "prepared", title: "Gut vorbereitet", earned: prepared, how: "Vor einem Test einen Lernweg vor dem Testtag geschafft.", progress: null },
    { id: "project", title: "Projekt gemeistert", earned: project, how: "Einen Lernweg für ein Projekt oder Referat geschafft.", progress: null },
  ];
}
