/**
 * Projects for children (pure, no IO; ADR-0013).
 * A project is an open task that is bigger than one afternoon: it has a project word in its title
 * (Referat, Plakat, Lesetagebuch, Projekt …) or its deadline is a week or more away. Steps are suggested per kind
 * and spread evenly up to the day before the deadline; the child edits them together with a parent.
 */
export type ProjectKind = "referat" | "plakat" | "lesen" | "projekt";
export interface ProjectTask { id: string; title: string; dueOn: string | null; done: boolean; seriesId: string | null; planEventId?: string | null; parentTaskId?: string | null }
export interface StepDraft { title: string; dueOn: string }

const WORDS: [ProjectKind, RegExp][] = [
  ["referat", /\b(referat|vortrag|präsentation|praesentation|kurzvortrag)\b/i],
  ["plakat", /\b(plakat|poster|collage)\b/i],
  ["lesen", /\b(lesetagebuch|lektüre|buchvorstellung|ganzschrift)\b/i],
  ["projekt", /\b(projekt|portfolio|mappe|modell|experiment|recherche|steckbrief)\b/i]
];
const TEMPLATES: Record<ProjectKind, string[]> = {
  referat: ["Aufgabe verstehen und Fragen notieren", "Infos sammeln (Buch, Internet, fragen)", "Gliederung machen", "Plakat oder Folien gestalten", "Vortrag laut üben (mit Uhr)", "Generalprobe vor der Familie"],
  plakat: ["Thema klären und Infos sammeln", "Skizze machen: Was kommt wohin?", "Plakat gestalten", "Prüfen und fertig machen"],
  lesen: ["Erstes Drittel lesen", "Zweites Drittel lesen", "Letztes Drittel lesen", "Einträge schreiben und fertig machen"],
  projekt: ["Aufgabe verstehen: Was genau ist zu tun?", "Material sammeln", "Hauptteil erledigen", "Fertig machen und prüfen"]
};
export const KIND_LABEL: Record<ProjectKind, string> = { referat: "Referat", plakat: "Plakat", lesen: "Lesetagebuch", projekt: "Projekt" };

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Which kind of project a task is, or null for ordinary homework. */
export function projectKind(t: ProjectTask, today: string): ProjectKind | null {
  if (t.done || t.seriesId || t.planEventId || t.parentTaskId) return null;
  for (const [kind, re] of WORDS) if (re.test(t.title)) return kind;
  return t.dueOn !== null && daysBetween(today, t.dueOn) >= 7 ? "projekt" : null;
}

/** Suggested steps, spread from today up to the day before the deadline (two weeks if there is none). */
export function suggestSteps(kind: ProjectKind, today: string, dueOn: string | null): StepDraft[] {
  const titles = TEMPLATES[kind];
  const span = Math.max(1, dueOn ? daysBetween(today, dueOn) : 14);
  return titles.map((title, i) => ({ title, dueOn: addDays(today, Math.max(0, Math.round((span * (i + 1)) / titles.length) - 1)) }));
}

/** Projects of one child: planned ones (with steps, progress, next step) and detected ones still to plan. */
export function childProjects<T extends ProjectTask>(tasks: T[], today: string) {
  const steps = new Map<string, T[]>();
  for (const t of tasks) if (t.parentTaskId) steps.set(t.parentTaskId, [...(steps.get(t.parentTaskId) ?? []), t]);
  const planned = [], toPlan = [];
  for (const t of tasks) {
    if (t.parentTaskId || t.seriesId || t.planEventId) continue;
    const own = (steps.get(t.id) ?? []).sort((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? "") || a.title.localeCompare(b.title));
    if (own.length) { if (!t.done) planned.push({ project: t, steps: own, done: own.filter(s => s.done).length, next: own.find(s => !s.done) ?? null }); continue; }
    const kind = projectKind(t, today);
    if (kind) toPlan.push({ project: t, kind });
  }
  const byDue = (a: { project: T }, b: { project: T }) => (a.project.dueOn ?? "9999").localeCompare(b.project.dueOn ?? "9999");
  return { planned: planned.sort(byDue), toPlan: toPlan.sort(byDue) };
}
