/**
 * Lernweg-Zustand (SPEC.md „State machine“) – pure reducer, so the same state works in the browser (offline,
 * localStorage) and on the server. Journey: proposed → accepted → in_progress ↔ paused → completed; cancelled apart.
 * Step: pending/active/done/skipped – a skipped step never counts as mastered. Self-check and checked results are
 * kept apart. The timer uses wall-clock stamps; a pause is explicit, so a reload loses no time.
 */
export type JourneyState = "proposed" | "accepted" | "in_progress" | "paused" | "completed" | "cancelled";
export type StepState = "pending" | "active" | "done" | "skipped";
export type SelfCheck = "new" | "some" | "sure";

export interface Journey {
  v: 1;
  id: string;
  taskId: string;
  methodId: string;
  special: string | null;
  state: JourneyState;
  steps: { id: string; state: StepState }[];
  index: number;
  /** Self assessment before and after – never shown as knowledge. */
  selfBefore: SelfCheck | null;
  selfAfter: SelfCheck | null;
  /** Objectively checked: correct of total (e.g. fractions 3/4). */
  checked: { correct: number; total: number };
  helpLevel: number;
  /** Explicit request for a grown-up's help (visible to parents). */
  askedParent: boolean;
  /** Active time in ms; `runningSince` = wall-clock start of the current active stretch. */
  activeMs: number;
  runningSince: number | null;
  updatedAt: number;
}

export type JourneyEvent =
  | { t: "accept"; now: number }
  | { t: "start"; now: number }
  | { t: "next"; now: number }
  | { t: "back"; now: number }
  | { t: "skip"; now: number }
  | { t: "pause"; now: number }
  | { t: "resume"; now: number }
  | { t: "help"; now: number }
  | { t: "ask-parent"; now: number }
  | { t: "checked"; correct: boolean; now: number }
  | { t: "self"; when: "before" | "after"; value: SelfCheck; now: number }
  | { t: "complete"; now: number }
  | { t: "cancel"; now: number };

export function newJourney(id: string, taskId: string, methodId: string, stepIds: string[], special: string | null = null, now = 0): Journey {
  return { v: 1, id, taskId, methodId, special, state: "proposed", steps: stepIds.map((s, i) => ({ id: s, state: i === 0 ? "active" : "pending" })),
    index: 0, selfBefore: null, selfAfter: null, checked: { correct: 0, total: 0 }, helpLevel: 0, askedParent: false, activeMs: 0, runningSince: null, updatedAt: now };
}

const stop = (j: Journey, now: number): Journey => j.runningSince === null ? j : { ...j, activeMs: j.activeMs + Math.max(0, now - j.runningSince), runningSince: null };
const run = (j: Journey, now: number): Journey => j.runningSince === null ? { ...j, runningSince: now } : j;
const setStep = (j: Journey, i: number, state: StepState) => j.steps.map((s, k) => k === i ? { ...s, state } : s);
const activate = (j: Journey, i: number) => ({ ...j, index: i, helpLevel: 0, steps: j.steps.map((s, k) => k === i && s.state === "pending" ? { ...s, state: "active" as StepState } : s) });

export function reduce(j: Journey, e: JourneyEvent): Journey {
  if (j.state === "completed" || j.state === "cancelled") return j;
  const at = { ...j, updatedAt: e.now };
  switch (e.t) {
    case "accept": return j.state === "proposed" ? { ...at, state: "accepted" } : j;
    case "start": case "resume": return (["proposed", "accepted", "paused"] as JourneyState[]).includes(j.state) ? run({ ...at, state: "in_progress" }, e.now) : j;
    case "pause": return j.state === "in_progress" ? { ...stop(at, e.now), state: "paused" } : j;
    case "next": {
      const steps = setStep(at, at.index, "done");
      const nextI = at.index + 1;
      return nextI < steps.length ? activate({ ...at, steps }, nextI) : { ...at, steps };
    }
    case "skip": {
      const steps = setStep(at, at.index, "skipped");
      const nextI = at.index + 1;
      return nextI < steps.length ? activate({ ...at, steps }, nextI) : { ...at, steps };
    }
    case "back": return at.index > 0 ? { ...at, index: at.index - 1, helpLevel: 0 } : j;
    case "help": return { ...at, helpLevel: at.helpLevel + 1 };
    case "ask-parent": return { ...at, askedParent: true };
    case "checked": return { ...at, checked: { correct: at.checked.correct + (e.correct ? 1 : 0), total: at.checked.total + 1 } };
    case "self": return e.when === "before" ? { ...at, selfBefore: e.value } : { ...at, selfAfter: e.value };
    case "complete": return { ...stop(at, e.now), state: "completed" };
    case "cancel": return { ...stop(at, e.now), state: "cancelled" };
  }
}

export const activeMinutes = (j: Journey, now: number) => Math.round((j.activeMs + (j.runningSince === null ? 0 : Math.max(0, now - j.runningSince))) / 60_000);
/** Steps really done (skipped ones never count). */
export const doneSteps = (j: Journey) => j.steps.filter(s => s.state === "done").length;

/** An event without its timestamp (the caller adds `now`); distributive over the union. */
export type JourneyAction = JourneyEvent extends infer E ? E extends JourneyEvent ? Omit<E, "now"> : never : never;
