"use client";
/**
 * Stimmung im Verlauf (parents, migration 0020): one line per child over the last 30 days (1 = 😢 … 5 = 😄), gaps
 * where no entry, legend + direct label, native tooltip per point, table view, week vs. last week, shared thoughts.
 * Colours: chart inks of the person colours (validated, docs: dataviz validator). No AI, no scoring of the child.
 */
import Link from "next/link";
import { Art } from "./CoachArt.tsx";
import { useState } from "react";
import { MOODS, moodFace, useChildrenMoods, type MoodEntry } from "../../lib/live/mood-client.ts";
import type { PersonColor } from "../../lib/live/takt.ts";
import { useTaktColors } from "../../lib/live/look-client.ts";
import { berlinDate } from "../../lib/live/google-client.ts";
import type { LiveFamily } from "../../lib/live/session.ts";

const DAYS = 30, W = 340, H = 200, L = 34, R = 12, T = 24, B = 26;
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const x = (i: number) => L + (i / (DAYS - 1)) * (W - L - R);
const y = (m: number) => T + ((5 - m) / 4) * (H - T - B);
const short = (ymd: string) => new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));

export function MoodTrends({ family }: { family: LiveFamily }) {
  const kids = family.members.filter(m => m.role === "child");
  const { colors } = useTaktColors(family.members);
  const all = useChildrenMoods(kids.map(k => k.personId), DAYS);
  const series = kids.map(k => ({ id: k.personId, name: k.name, color: colors[k.personId], moods: all[k.personId] ?? [] }));
  const today = berlinDate(new Date());
  const days = Array.from({ length: DAYS }, (_, i) => addDays(today, i - DAYS + 1));
  const [table, setTable] = useState(false);
  const any = series.some(s => s.moods.length);
  return (
    <div className="fo-live">
      <header className="fo-coach-hero fo-parent-hero"><Art id="pause" size="card" eager /><span><p className="fo-eyebrow">Stimmung</p><h1>Wie geht es den Kindern?</h1>
        <p>Die Gesichter aus dem Gefühlsbarometer der letzten 30 Tage. Gedanken nur, wenn ein Kind sie geteilt hat.</p></span></header>
      {!any ? <p className="fo-live-small">Noch keine Einträge. Die Kinder finden „Wie war dein Tag?“ auf ihrer Startseite.</p> : <>
        <ul className="fo-mood-legend" aria-label="Legende">
          {series.map(s => <li key={s.id}><span style={{ background: chartInk(s.color) }} aria-hidden="true" />{s.name}</li>)}
        </ul>
        <figure className="fo-mood-chart">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Stimmung der letzten 30 Tage: ${series.map(s => `${s.name} ${s.moods.length} Einträge`).join(", ")}`}>
            {[1, 2, 3, 4, 5].map(m => <g key={m}><line x1={L} x2={W - R} y1={y(m)} y2={y(m)} className="fo-mood-chart__grid" />
              <text x={L - 8} y={y(m) + 5} textAnchor="end" className="fo-mood-chart__face">{moodFace(m)}</text></g>)}
            {[0, 7, 14, 21, 29].map(i => <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="fo-mood-chart__tick">{i === 29 ? "heute" : short(days[i]).split(",")[1]?.trim() ?? ""}</text>)}
            {series.map(s => {
              const pts = days.map((d, i) => ({ d, i, m: s.moods.find(e => e.day === d)?.mood }));
              const segs: string[] = []; let cur = "";
              pts.forEach(p => { if (p.m) { cur += `${cur ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.m).toFixed(1)}`; } else if (cur) { segs.push(cur); cur = ""; } });
              if (cur) segs.push(cur);
              const last = [...pts].reverse().find(p => p.m);
              return (
                <g key={s.id} style={{ color: chartInk(s.color) }}>
                  {segs.map((d, k) => <path key={k} d={d} className="fo-mood-chart__line" />)}
                  {pts.filter(p => p.m).map(p => <circle key={p.d} cx={x(p.i)} cy={y(p.m!)} r={4.5} className="fo-mood-chart__dot"><title>{`${s.name}, ${short(p.d)}: ${MOODS.find(m => m.v === p.m)?.label}`}</title></circle>)}
                  {last && <text x={Math.min(x(last.i) + 8, W - R)} y={y(last.m!) - 8} className="fo-mood-chart__label" textAnchor={x(last.i) > W - 60 ? "end" : "start"}>{s.name}</text>}
                </g>
              );
            })}
          </svg>
          <figcaption className="fo-live-small">Lücken = an dem Tag kein Eintrag. Tippe auf einen Punkt für das Datum.</figcaption>
        </figure>
        <div className="fo-mood-weeks">
          {series.map(s => <WeekCompare key={s.id} name={s.name} moods={s.moods} today={today} />)}
        </div>
        <button type="button" className="fo-live-link" onClick={() => setTable(t => !t)} aria-expanded={table}>{table ? "Tabelle ausblenden" : "Als Tabelle zeigen"}</button>
        {table && (
          <div className="fo-mood-table" role="region" aria-label="Stimmung als Tabelle" tabIndex={0}>
            <table><thead><tr><th scope="col">Tag</th>{series.map(s => <th key={s.id} scope="col">{s.name}</th>)}</tr></thead>
              <tbody>{[...days].reverse().filter(d => series.some(s => s.moods.some(m => m.day === d))).map(d => (
                <tr key={d}><th scope="row">{short(d)}</th>{series.map(s => { const m = s.moods.find(e => e.day === d); return <td key={s.id}>{m ? `${moodFace(m.mood)} ${MOODS.find(x => x.v === m.mood)?.label}` : "–"}</td>; })}</tr>
              ))}</tbody></table>
          </div>
        )}
        <section aria-labelledby="mood-shared">
          <h2 id="mood-shared" className="fo-live-subhead">Geteilte Gedanken</h2>
          {series.flatMap(s => s.moods.filter(m => m.shared && (m.went_well || m.do_better || m.thoughts)).map(m => ({ ...m, who: s.name }))).length === 0
            ? <p className="fo-live-small">Noch nichts geteilt. Das entscheiden die Kinder selbst.</p>
            : series.flatMap(s => s.moods.filter(m => m.shared && (m.went_well || m.do_better || m.thoughts)).map(m => (
              <blockquote key={`${s.id}${m.day}`} className="fo-live-moodnote">
                <strong>{s.name}, {short(m.day)} {moodFace(m.mood)}</strong>
                {m.went_well && <><br />Lief gut: {m.went_well}</>}{m.do_better && <><br />Besser machen: {m.do_better}</>}{m.thoughts && <><br />Gedanken: {m.thoughts}</>}
              </blockquote>)))}
        </section>
      </>}
      <Link className="fo-live-link" href="/command">Zurück zu Heute</Link>
    </div>
  );
}

const chartInk = (c: PersonColor) => `var(--fo-chart-${c})`;

function WeekCompare({ name, moods, today }: { name: string; moods: MoodEntry[]; today: string }) {
  const avg = (from: string, to: string) => { const l = moods.filter(m => m.day > from && m.day <= to); return l.length ? l.reduce((a, m) => a + m.mood, 0) / l.length : null; };
  const now = avg(addDays(today, -7), today), before = avg(addDays(today, -14), addDays(today, -7));
  const trend = now === null || before === null ? "" : now - before > 0.3 ? "besser als letzte Woche" : before - now > 0.3 ? "etwas schwerer als letzte Woche" : "ähnlich wie letzte Woche";
  return (
    <div className="fo-mood-week">
      <strong>{name}</strong>
      <span>{now === null ? "diese Woche kein Eintrag" : `diese Woche meist ${moodFace(Math.round(now))}`}</span>
      {trend && <small>{trend}</small>}
    </div>
  );
}
