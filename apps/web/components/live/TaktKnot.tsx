"use client";
/**
 * The Familien-Takt sign (Design 2): the four interlocking shapes of the app icon, one per person. Each shape
 * fills with that person's share of today; when all are full the sign "snaps" (scale + short vibration).
 * Colours come from the person tokens (--fo-person-*); no hex here.
 */
import Link from "next/link";
import { useEffect, useRef, type CSSProperties } from "react";
import type { PersonColor } from "../../lib/live/takt.ts";

export interface TaktPart { id: string; name: string; color: PersonColor; done: number; total: number; href?: string }
const SLOTS = [
  { left: 40, top: 10, w: 150, h: 90 }, { left: 160, top: 40, w: 90, h: 150 },
  { left: 70, top: 160, w: 150, h: 90 }, { left: 10, top: 70, w: 90, h: 150 }
];
const pct = (p: TaktPart) => (p.total === 0 ? 100 : Math.round((p.done / p.total) * 100));

export function TaktKnot({ parts, size = 240, label, mutedOthers }: { parts: TaktPart[]; size?: number; label: string; mutedOthers?: string }) {
  const shown = parts.slice(0, 4);
  const complete = shown.length > 0 && shown.every(p => pct(p) === 100);
  const was = useRef(complete);
  useEffect(() => {
    if (complete && !was.current) { try { navigator.vibrate?.([30, 40, 60]); } catch { /* none */ } }
    was.current = complete;
  }, [complete]);
  const scale = size / 300;
  return (
    <div className="fo-takt" style={{ width: size, height: size }} role="img" aria-label={label} data-complete={complete}>
      <div className="fo-takt__inner" style={{ transform: `rotate(45deg) scale(${scale})` }}>
        {SLOTS.map((s, i) => {
          const p = shown[i];
          const style = {
            left: s.left, top: s.top, width: s.w, height: s.h,
            ["--c" as string]: p ? `var(--fo-person-${p.color})` : "var(--fo-stroke)",
            ["--cd" as string]: p ? `var(--fo-person-${p.color}-deep)` : "var(--fo-stroke)",
            ["--p" as string]: `${p ? pct(p) : 100}%`
          } as CSSProperties;
          return <span key={i} className="fo-takt__petal" data-empty={!p} data-muted={!!p && mutedOthers !== undefined && p.id !== mutedOthers} style={style} />;
        })}
      </div>
    </div>
  );
}

/** Legend under the sign: name, colour, state; links to that person's tasks where given. */
export function TaktLegend({ parts }: { parts: TaktPart[] }) {
  return (
    <ul className="fo-takt-legend">
      {parts.slice(0, 4).map(p => {
        const body = <><span className="fo-takt-legend__dot" style={{ ["--c" as string]: `var(--fo-person-${p.color})` } as CSSProperties} aria-hidden="true" />
          <span>{p.name}</span><small>{p.total === 0 ? "frei" : p.done >= p.total ? "fertig ✓" : `${p.done}/${p.total}`}</small></>;
        return <li key={p.id}>{p.href ? <Link href={p.href}>{body}</Link> : <span className="fo-takt-legend__static">{body}</span>}</li>;
      })}
    </ul>
  );
}
