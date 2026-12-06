/**
 * Wiederholungsvorschläge (SPEC.md spaced-review): start gaps 1/3/7 days as a product heuristic – shorter after
 * mistakes, longer when sure. Never after the test date (unless the child asks for long-term review). A proposal is
 * only a proposal: it becomes a task after the child (or a parent) confirms it. Dedupe key: child + topic + day.
 */
export type ReviewResult = "wrong" | "unsure" | "right";
export interface ReviewInput {
  childId: string;
  topic: string;
  today: string;
  result: ReviewResult;
  /** How many reviews of this topic were already done (0 = first). */
  round: number;
  testDay?: string | null;
  /** Days that are already full (e.g. ≥ 3 open tasks): the proposal moves to the next free day. */
  busyDays?: string[];
}
export interface ReviewProposal { day: string; minutes: number; reason: string; dedupeKey: string }

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const GAPS = [1, 3, 7, 14];

export function proposeReview(i: ReviewInput): ReviewProposal | null {
  const base = GAPS[Math.min(i.round, GAPS.length - 1)];
  const gap = i.result === "wrong" ? 1 : i.result === "unsure" ? Math.max(1, Math.floor(base / 2)) : base;
  let day = addDays(i.today, gap);
  const busy = new Set(i.busyDays ?? []);
  for (let k = 0; k < 7 && busy.has(day); k++) day = addDays(day, 1);
  if (i.testDay) {
    if (i.today >= i.testDay) return null;               // test is over: no automatic review
    if (day >= i.testDay) day = addDays(i.testDay, -1);  // last chance: the day before
    if (day <= i.today) return null;
  }
  const reason = i.result === "wrong" ? "Morgen noch einmal kurz – dann sitzt es besser."
    : i.result === "unsure" ? "Bald noch einmal, damit es sicher wird."
    : gap === 1 ? "Morgen kurz prüfen, ob es noch sitzt." : `In ${gap} Tagen kurz prüfen, ob es noch sitzt.`;
  return { day, minutes: 5, reason, dedupeKey: `${i.childId}|${i.topic.trim().toLowerCase()}|${day}` };
}

/** Same child, topic and day are proposed once, however often the job runs. */
export function dedupe<T extends { dedupeKey: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter(x => (seen.has(x.dedupeKey) ? false : (seen.add(x.dedupeKey), true)));
}

/**
 * Projektplan (SPEC.md project-plan): steps backwards from the deadline, one buffer day before it, never in the past.
 * Warns instead of silently squeezing when there is not enough time.
 */
export function planProjectBackwards(steps: string[], today: string, due: string): { plan: { title: string; day: string }[]; warning: string | null } {
  const last = addDays(due, -2); // one free buffer day before the deadline
  const days: string[] = [];
  for (let d = today; d <= last; d = addDays(d, 1)) days.push(d);
  if (!days.length) return { plan: steps.map(title => ({ title, day: today })), warning: "Bis zur Abgabe ist kaum Zeit – sprich mit Mama oder Papa, was zuerst kommt." };
  const plan = steps.map((title, k) => ({ title, day: days[Math.min(days.length - 1, Math.floor((k * days.length) / steps.length))] }));
  return { plan, warning: days.length < steps.length ? "Mehrere Schritte fallen auf einen Tag – vielleicht kürzer planen." : null };
}
