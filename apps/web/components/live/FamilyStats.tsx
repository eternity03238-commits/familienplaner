"use client";
/**
 * „Wie läuft es?“ (parents, Entwurf D): last 4 weeks of the family's tasks. Erledigt-Quote, this week per person
 * (filled circle = alles erledigt, Ring = noch offen, gestrichelt = nicht geschafft), rate per weekday.
 * Shapes and text carry the meaning, colour only names the person. Data: tasks the parent may read (RLS).
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { getSupabase } from "../../lib/supabase/browser.ts";
import { berlinDate } from "../../lib/live/google-client.ts";
import { addDays, familyStats, type DayState, type StatRow } from "../../lib/live/stats.ts";
import { familyColors } from "../../lib/live/takt.ts";
import { usePeopleLooks } from "../../lib/live/look-client.ts";
import { useOnChange } from "../../lib/live/entries.ts";
import type { LiveFamily } from "../../lib/live/session.ts";

const WD = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const WD_LONG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const STATE_LABEL: Record<DayState, string> = { done: "alles erledigt", open: "noch offen", missed: "nicht alles geschafft", free: "nichts geplant", future: "kommt noch" };

function useStatRows(from: string, to: string) {
  const [rows, setRows] = useState<StatRow[] | null>(null);
  const [tick, setTick] = useState(0);
  useOnChange(() => setTick(t => t + 1));
  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = getSupabase(); if (!sb) return;
      const { data } = await sb.from("tasks").select("child_person_id,due_on,status").gte("due_on", from).lte("due_on", to).neq("status", "cancelled").limit(3000);
      if (alive) setRows((data ?? []).map(r => ({ person: r.child_person_id as string, day: r.due_on as string, done: r.status === "done" })));
    })();
    return () => { alive = false; };
  }, [from, to, tick]);
  return rows;
}

export function FamilyStats({ family }: { family: LiveFamily }) {
  const [today] = useState(() => berlinDate(new Date()));
  const rows = useStatRows(addDays(today, -27), today);
  const looks = usePeopleLooks(family.members.filter(m => m.role === "child").map(m => m.personId));
  const colors = familyColors(family.members, looks);
  const people = [...family.members].sort((a, b) => (a.role === b.role ? 0 : a.role === "child" ? -1 : 1));
  const s = rows ? familyStats(rows, people.map(p => p.personId), today) : null;
  const max = Math.max(1, ...(s?.weekdays.map(w => w.rate ?? 0) ?? [1]));
  return (
    <div className="fo-live">
      <header className="fo-viewhead"><p className="fo-eyebrow">Letzte 4 Wochen</p><h1>Wie läuft es?</h1>
        <p>Alle Aufgaben der Familie zusammen – zum Hinschauen, nicht zum Vergleichen.</p></header>
      {!s ? <p className="fo-live-small" role="status">Wird geladen …</p> : s.total === 0 ? <p className="fo-live-small">Noch keine Aufgaben in den letzten vier Wochen.</p> : <>
        <section className="fo-stat-card" aria-labelledby="st-rate">
          <h2 id="st-rate" className="fo-sr-only">Erledigt</h2>
          <p className="fo-stat-big"><strong>{Math.round((s.rate ?? 0) * 100)} %</strong>
            <span>erledigt{s.trend === "up" ? ", mehr als letzte Woche" : s.trend === "down" ? ", etwas weniger als letzte Woche" : s.trend === "same" ? ", wie letzte Woche" : ""}</span></p>
          <span className="fo-stat-bar" role="img" aria-label={`${Math.round((s.rate ?? 0) * 100)} Prozent erledigt`}><span style={{ inlineSize: `${Math.round((s.rate ?? 0) * 100)}%` }} /></span>
        </section>
        <section className="fo-stat-card" aria-labelledby="st-week">
          <h2 id="st-week">Diese Woche</h2>
          <table className="fo-stat-week">
            <thead><tr><th scope="col"><span className="fo-sr-only">Person</span></th>{WD.map(d => <th key={d} scope="col">{d}</th>)}</tr></thead>
            <tbody>{s.week.map(w => {
              const m = people.find(p => p.personId === w.person)!;
              return (
                <tr key={w.person}>
                  <th scope="row"><Link href={`/command/planung?kind=${w.person}`}>{m.isMe ? "Du" : m.name}</Link></th>
                  {w.days.map((d, i) => <td key={i}><span className="fo-stat-dot" data-state={d} style={{ ["--c" as string]: `var(--fo-person-${colors[w.person] ?? "violet"})` } as React.CSSProperties} title={`${WD_LONG[i]}: ${STATE_LABEL[d]}`}><span className="fo-sr-only">{STATE_LABEL[d]}</span></span></td>)}
                </tr>
              );
            })}</tbody>
          </table>
          <p className="fo-stat-legend"><span><span className="fo-stat-dot" data-state="done" /> alles erledigt</span><span><span className="fo-stat-dot" data-state="open" /> noch offen</span><span><span className="fo-stat-dot" data-state="missed" /> nicht geschafft</span></p>
        </section>
        <section className="fo-stat-card" aria-labelledby="st-wd">
          <div className="fo-stat-head"><h2 id="st-wd">Nach Wochentag</h2>{s.best !== null && <span>{WD_LONG[s.best]} klappt am besten</span>}</div>
          <ul className="fo-stat-bars">
            {s.weekdays.map(w => (
              <li key={w.weekday} data-best={w.weekday === s.best}>
                <small>{w.rate === null ? "–" : `${Math.round(w.rate * 100)} %`}</small>
                <span style={{ blockSize: `${w.rate === null ? 4 : Math.max(6, Math.round((w.rate / max) * 96))}px` }} aria-hidden="true" />
                <span className="fo-sr-only">{WD_LONG[w.weekday]}: {w.rate === null ? "keine Aufgaben" : `${Math.round(w.rate * 100)} Prozent erledigt`}</span>
                <b aria-hidden="true">{WD[w.weekday]}</b>
              </li>
            ))}
          </ul>
        </section>
      </>}
      <Link className="fo-live-link" href="/command">Zurück zu Heute</Link>
    </div>
  );
}
