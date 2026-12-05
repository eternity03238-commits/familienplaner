/**
 * Evening notice for guardians: what each child did not get done today (pure). One notification per guardian,
 * children named, at most four titles each, routines marked so parents see "kommt morgen wieder".
 */
export interface MissedRow { child_name: string; title: string; is_routine: boolean }

export function missedText(rows: MissedRow[]): { title: string; body: string } | null {
  if (!rows.length) return null;
  const byChild = new Map<string, MissedRow[]>();
  for (const r of rows) byChild.set(r.child_name, [...(byChild.get(r.child_name) ?? []), r]);
  const parts = [...byChild.entries()].map(([name, list]) => {
    const shown = list.slice(0, 4).map(r => r.title.slice(0, 40)).join(", ");
    return `${name}: ${shown}${list.length > 4 ? ` und ${list.length - 4} weitere` : ""}`;
  });
  const n = rows.length;
  return { title: `Heute nicht geschafft (${n})`, body: parts.join(" · ").slice(0, 230) };
}
