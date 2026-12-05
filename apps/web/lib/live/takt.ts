/**
 * Familien-Takt (Design 2, pure): person colours, each person's share of today, and "Takt-Tage" (days on which
 * every child finished everything due that day). Colours: adults violet, tangerine; children the colour they
 * picked (look), else coral, lilac, … – never two people with the same colour.
 */
/** Only the four colours of the original 3D icon: each person is one of its shapes. */
export type PersonColor = "violet" | "tangerine" | "coral" | "lilac";
const LOOK_COLOR: Record<string, PersonColor> = { explorer: "lilac", sunset: "coral" };
const ORDER: PersonColor[] = ["violet", "tangerine", "coral", "lilac"];

export function familyColors(members: { personId: string; role: string }[], looks: Record<string, string>): Record<string, PersonColor> {
  const out: Record<string, PersonColor> = {}, used = new Set<PersonColor>();
  const take = (id: string, wish: PersonColor | undefined) => {
    const c = wish && !used.has(wish) ? wish : ORDER.find(o => !used.has(o)) ?? "violet";
    out[id] = c; used.add(c);
  };
  const adults = members.filter(m => m.role !== "child"), kids = members.filter(m => m.role === "child");
  adults.forEach((m, i) => take(m.personId, i === 0 ? "violet" : i === 1 ? "tangerine" : undefined));
  kids.forEach(m => take(m.personId, LOOK_COLOR[looks[m.personId] ?? ""]));
  kids.forEach((m, i) => { if (!looks[m.personId] && i < 2 && !Object.values(out).includes(i === 0 ? "coral" : "lilac")) { used.delete(out[m.personId]); take(m.personId, i === 0 ? "coral" : "lilac"); } });
  return out;
}

export interface DayTask { dueOn: string | null; done: boolean }
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Days in a row (ending yesterday or today) on which nothing due stayed open. Days without tasks don't break it. */
export function taktStreak(tasks: DayTask[], today: string, maxDays = 30): number {
  const due = new Map<string, { open: number; total: number }>();
  for (const t of tasks) if (t.dueOn && t.dueOn <= today && t.dueOn > addDays(today, -maxDays - 1)) {
    const d = due.get(t.dueOn) ?? { open: 0, total: 0 }; d.total++; if (!t.done) d.open++; due.set(t.dueOn, d);
  }
  let n = 0;
  const todayState = due.get(today);
  if (todayState && todayState.total > 0 && todayState.open === 0) n++;
  for (let i = 1; i <= maxDays; i++) {
    const d = due.get(addDays(today, -i));
    if (!d || d.total === 0) continue;
    if (d.open > 0) break;
    n++;
  }
  return n;
}
