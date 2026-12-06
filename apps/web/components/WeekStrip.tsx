"use client";
import { dayOfMonth, weekdayShort } from "../lib/preview/model.ts";

/** Weekday selector. Each day really switches the data below (V1.2 audit item 2). */
export function WeekStrip({ days, value, onChange, label, marks, today }: { days: string[]; value: string; onChange: (d: string) => void; label: string; marks?: Record<string, number>; today?: string }) {
  return (
    <div className="fo-week" role="group" aria-label={label} data-days={days.length}>
      {days.map(d => (
        <button key={d} type="button" className="fo-week__day" aria-pressed={d === value} data-today={d === today || undefined} onClick={() => onChange(d)}
          aria-label={marks ? `${weekdayShort(d)} ${dayOfMonth(d)}.${d === today ? ", heute" : ""}${marks[d] ? `, ${marks[d]} offen` : ""}` : undefined}>
          <span>{weekdayShort(d)}</span><strong>{dayOfMonth(d)}</strong>
          {marks && <i className="fo-week__mark" data-on={!!marks[d]} aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
}
