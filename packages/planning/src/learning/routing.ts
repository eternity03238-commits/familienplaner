/**
 * Routing: which method fits a task (SPEC.md „Routingmatrix“). Pure and deterministic – the same input always gives
 * the same suggestion. Decided by the learning goal the task implies, not by the subject alone. Never recommends a
 * method that is not `released`. A short routine gets no learning path (direct completion stays the main action).
 */
import { METHODS, recommendable, type GoalType, type MethodId } from "./methods.ts";

export type TaskType =
  | "vocabulary" | "poem" | "nonfiction" | "dictation" | "math" | "formulas" | "history" | "biology"
  | "presentation" | "essay" | "exam" | "project" | "start-trouble" | "focus-trouble" | "unknown";

export interface CoachTask {
  title: string;
  subject?: string | null;
  details?: string | null;
  kind?: string | null;          // 'school' | 'routine' | null
  isRoutine?: boolean;           // a repeating copy (Plank, Ranzen)
  dueOn?: string | null;
  isExamStep?: boolean;          // a step of a learning plan for a test
}
export interface CoachContext { today: string; freeMinutesToday?: number | null; ageYears?: number | null }

export interface Recommendation {
  type: TaskType;
  goal: GoalType | null;
  /** null = no learning path suggested; "Erledigen" stays the only main action. */
  primary: MethodId | null;
  secondary: MethodId | null;
  reason: string;
  minutes: number;
  alternatives: MethodId[];
  /** Special route instead of the generic method path. */
  special: "fractions" | "moewenflug-flashcards" | "moewenflug-lighthouse" | null;
  /** What the coach would still need to know (asked once, never blocking). */
  missing: string[];
  warnings: string[];
}

const SUBJ: [RegExp, string][] = [
  [/\b(englisch|english|eng)\b/i, "englisch"], [/\b(mathe|mathematik|ma)\b/i, "mathe"], [/\b(deutsch|deu)\b/i, "deutsch"],
  [/\b(geschichte|ges)\b/i, "geschichte"], [/\b(bio|biologie)\b/i, "bio"], [/\b(physik|chemie|nawi|nat)\b/i, "nawi"],
  [/\b(geo|geographie|geografie|erdkunde)\b/i, "geo"], [/\b(französisch|latein|spanisch)\b/i, "sprache"],
];
const subjectKey = (t: CoachTask) => { const x = `${t.subject ?? ""} ${t.title}`; for (const [re, k] of SUBJ) if (re.test(x)) return k; return null; };

export function classify(t: CoachTask): TaskType {
  const text = `${t.title} ${t.details ?? ""}`.toLowerCase(), subj = subjectKey(t);
  if (/\b(konzentrier|ablenk)/.test(text)) return "focus-trouble";
  if (/\b(anfangen|start(en)? fällt|keine lust)\b/.test(text)) return "start-trouble";
  if (/\b(referat|vortrag|präsentation|plakat)\b/.test(text)) return "presentation";
  if (/\b(projekt|lesetagebuch|portfolio)\b/.test(text)) return "project";
  if (/\b(aufsatz|erörterung|bericht schreiben|geschichte schreiben|erzählung|brief schreiben)\b/.test(text)) return "essay";
  if (/\b(diktat|rechtschreib)\b/.test(text)) return "dictation";
  if (/\b(gedicht|auswendig|strophe)\b/.test(text)) return "poem";
  if (/\b(vokabel\w*|wörter lernen|words|unit \d+ lernen)\b/.test(text)) return "vocabulary";
  if (/\b(formel\w*)\b/.test(text)) return "formulas";
  if (/\b(klassenarbeit|klausur|test|lernkontrolle|lk)\b/.test(text) || t.isExamStep) return "exam";
  if (subj === "mathe" || /\b(bruch|brüche|rechnen|aufgabe \d|nr\.? ?\d)\b/.test(text) && subj === "mathe") return "math";
  if (/\b(sachtext|text lesen|lesen s\.|textarbeit|lesebuch)\b/.test(text)) return "nonfiction";
  if (subj === "geschichte") return "history";
  if (subj === "bio") return "biology";
  return "unknown";
}

const daysUntil = (today: string, due?: string | null) =>
  due ? Math.round((Date.parse(`${due}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000) : null;

/** Fraction addition/subtraction in title or details ("Brüche addieren", "3/4 + 1/8"). */
export const isFractionTask = (t: CoachTask) => /\b(bruch|brüche|bruchrechn)/i.test(`${t.title} ${t.details ?? ""}`) || /\d+\s*\/\s*\d+\s*[+-]\s*\d+\s*\/\s*\d+/.test(`${t.title} ${t.details ?? ""}`);

const ROUTE: Record<TaskType, { goal: GoalType | null; primary: MethodId | null; secondary: MethodId | null; reason: string }> = {
  vocabulary:      { goal: "remember",   primary: "flashcards",        secondary: "keyword",          reason: "Wörter bleiben am besten, wenn du sie verdeckt abrufst und verteilt wiederholst." },
  poem:            { goal: "remember",   primary: "chain",             secondary: "recall",           reason: "Abschnittsweise merken und frei aufsagen hilft bei der Reihenfolge." },
  nonfiction:      { goal: "understand", primary: "five-step-reading", secondary: "self-explanation", reason: "Mit eigenen Fragen liest du gezielter und kannst es danach erklären." },
  dictation:       { goal: "correct",    primary: "reverse-proofread", secondary: "spaced-review",    reason: "Rückwärts lesen lenkt den Blick auf jedes einzelne Wort." },
  math:            { goal: "apply",      primary: "worked-example",    secondary: "self-explanation", reason: "Ein Beispiel verstehen und dann eine ähnliche Aufgabe selbst lösen." },
  formulas:        { goal: "remember",   primary: "flashcards",        secondary: "worked-example",   reason: "Formel abrufen und gleich anwenden, mit Einheiten." },
  history:         { goal: "understand", primary: "mindmap",           secondary: "recall",           reason: "Zusammenhänge sichtbar machen und dann aus dem Kopf erklären." },
  biology:         { goal: "understand", primary: "mindmap",           secondary: "recall",           reason: "Eine Skizze ordnet die Teile, Abrufen festigt sie." },
  presentation:    { goal: "plan",       primary: "project-plan",      secondary: "mindmap",          reason: "Vom Vortragstag rückwärts planen, mit Probe und Puffer." },
  essay:           { goal: "produce",    primary: "cluster",           secondary: "reverse-proofread", reason: "Erst Ideen sammeln und ordnen, dann schreiben, Rechtschreibung extra prüfen." },
  exam:            { goal: "remember",   primary: "recall",            secondary: "spaced-review",    reason: "Kurze Selbsttests über mehrere Tage helfen mehr als einmal lange lesen." },
  project:         { goal: "plan",       primary: "project-plan",      secondary: null,               reason: "Rückwärts von der Frist planen, mit Etappen und Puffer." },
  "start-trouble": { goal: "focus",      primary: "focus-anchor",      secondary: null,               reason: "Ein kleiner erster Schritt und eine kurze Fokuszeit machen den Anfang leichter." },
  "focus-trouble": { goal: "focus",      primary: "focus-anchor",      secondary: null,               reason: "Kürzere Blöcke mit Pausen – und vorher den Platz frei machen." },
  unknown:         { goal: null,         primary: null,                secondary: null,               reason: "Für diese Aufgabe gibt es keinen besonderen Lernweg. Du kannst sie direkt erledigen." },
};

export function recommend(t: CoachTask, ctx: CoachContext): Recommendation {
  const type = classify(t), r = ROUTE[type], subj = subjectKey(t);
  const warnings: string[] = [], missing: string[] = [];
  const due = daysUntil(ctx.today, t.dueOn);
  const base = { type, goal: r.goal, secondary: null as MethodId | null, alternatives: [] as MethodId[], special: null as Recommendation["special"], missing, warnings };
  // A routine (Plank, Ranzen) never gets a learning path.
  if (t.isRoutine || t.kind === "routine") return { ...base, type, goal: null, primary: null, reason: "Das ist eine Routine – einfach erledigen.", minutes: 0 };
  if (due !== null && due < 0) warnings.push("Die Frist ist schon vorbei.");
  let primary = r.primary, secondary = r.secondary, reason = r.reason;
  let special: Recommendation["special"] = null;
  if (subj === "englisch" && (type === "vocabulary" || type === "exam")) special = type === "vocabulary" ? "moewenflug-flashcards" : "moewenflug-lighthouse";
  if (type === "math" && isFractionTask(t)) special = "fractions";
  if (type === "exam" && due !== null && due <= 1) { primary = "recall"; secondary = null; reason = "Der Test ist bald: lieber kurz aus dem Kopf abrufen als neu lernen."; }
  if ((type === "nonfiction" || type === "history" || type === "biology") && !t.details) missing.push("Welcher Text oder welches Thema? Ein kurzer Ausschnitt reicht.");
  const method = primary ? METHODS[primary] : null;
  // A method still in editorial review is not suggested: a released alternative, else the released secondary.
  if (method && !recommendable(method)) {
    primary = method.alternatives.find(a => recommendable(METHODS[a])) ?? (secondary && recommendable(METHODS[secondary]) ? secondary : null);
    if (primary === secondary) secondary = null;
  }
  if (secondary && !recommendable(METHODS[secondary])) secondary = null;
  const minutes = primary ? METHODS[primary].minutes : 0;
  if (ctx.freeMinutesToday != null && minutes > ctx.freeMinutesToday) warnings.push(`Heute sind nur noch etwa ${ctx.freeMinutesToday} Minuten frei – du kannst kürzer machen.`);
  const alternatives = primary ? METHODS[primary].alternatives.filter(a => a !== secondary && recommendable(METHODS[a])) : [];
  return { type, goal: r.goal, primary, secondary, reason, minutes, alternatives, special, missing, warnings };
}

/**
 * Optional start value for a focus block: age × 2 minutes (handout p. 20) – a heuristic, not a limit. Clamped 10–30;
 * the child chooses shorter or longer.
 */
export const focusStartMinutes = (ageYears?: number | null) => Math.min(30, Math.max(10, Math.round((ageYears ?? 10) * 2)));

/** Lernziel chosen by the child: keep the current method if it serves that goal, else the suggestion's alternatives,
 *  else the first released method for the goal. Never a method under review or research. */
export function methodForGoal(goal: GoalType, current: MethodId | null, rec: Pick<Recommendation, "primary" | "alternatives" | "secondary">): MethodId | null {
  const fits = (id: MethodId | null | undefined): id is MethodId => !!id && recommendable(METHODS[id]) && METHODS[id].goals.includes(goal);
  if (fits(current)) return current;
  return [rec.primary, ...rec.alternatives, rec.secondary].find(fits)
    ?? (Object.values(METHODS).find(m => recommendable(m) && m.goals.includes(goal))?.id as MethodId | undefined) ?? current;
}
