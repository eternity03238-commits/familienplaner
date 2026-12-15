/**
 * Familien-Statistik (parents, Entwurf D): computed from the family's task rows the parent may read (RLS).
 * Pure: rate over the window, this week per person, rate per weekday. No scores per child are compared.
 */
export interface StatRow { person: string; day: string; done: boolean }
export type DayState = "done" | "open" | "missed" | "free" | "future";

const DAY = 86_400_000;
export const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** Monday of the week containing ymd. */
export const monday = (ymd: string) => addDays(ymd, -((new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7));
const rate = (rows: StatRow[]) => rows.length ? rows.filter(r => r.done).length / rows.length : null;

export function familyStats(rows: StatRow[], people: string[], today: string, windowDays = 28) {
  const from = addDays(today, -(windowDays - 1));
  const inWin = rows.filter(r => r.day >= from && r.day <= today);
  const last7 = rate(inWin.filter(r => r.day > addDays(today, -7)));
  const prev7 = rate(inWin.filter(r => r.day <= addDays(today, -7) && r.day > addDays(today, -14)));
  const mon = monday(today);
  const week = people.map(p => ({
    person: p,
    days: Array.from({ length: 7 }, (_, i): DayState => {
      const d = addDays(mon, i);
      if (d > today) return "future";
      const mine = inWin.filter(r => r.person === p && r.day === d);
      if (!mine.length) return "free";
      if (mine.every(r => r.done)) return "done";
      return d === today ? "open" : "missed";
    }),
  }));
  // Weekday pattern: 0 = Monday … 6 = Sunday; only days that are over (today counts once it is done).
  const weekdays = Array.from({ length: 7 }, (_, w) => {
    const l = inWin.filter(r => (new Date(`${r.day}T12:00:00Z`).getUTCDay() + 6) % 7 === w && (r.day < today));
    return { weekday: w, rate: rate(l), count: l.length };
  });
  const ranked = weekdays.filter(w => w.rate !== null && w.count >= 3).sort((a, b) => b.rate! - a.rate!);
  return {
    rate: rate(inWin.filter(r => r.day < today || r.done)),
    total: inWin.length,
    trend: last7 === null || prev7 === null ? null : last7 - prev7 > 0.05 ? "up" : prev7 - last7 > 0.05 ? "down" : "same",
    week,
    weekdays,
    best: ranked.length >= 2 && ranked[0].rate! > ranked[1].rate! ? ranked[0].weekday : null, // a tie names no day
  };
}
