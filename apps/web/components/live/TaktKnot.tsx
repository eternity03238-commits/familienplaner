"use client";
/**
 * The Familien-Takt sign (Design 2) built from the ORIGINAL 3D app icon: its four shapes are separate layers
 * (public/brand/v3/takt, cut from docs/design/brand/familyos-app-icon-3d.png). Each person is one shape; the
 * shape fills from the bottom with that person's share of today (a light, airy version shows what is open).
 * When everyone is done the layers form the original icon exactly and the sign snaps (scale + short vibration).
 */
import Link from "next/link";
import { useEffect, useRef, type CSSProperties } from "react";
import type { PersonColor } from "../../lib/live/takt.ts";
import { taktLayerUrl } from "../../lib/art/paths.ts";

export interface TaktPart { id: string; name: string; color: PersonColor; done: number; total: number; href?: string }
const LAYERS: PersonColor[] = ["violet", "lilac", "tangerine", "coral"];
/** Vertical extent of each shape in the original (percent of the icon height, measured from the cut layers). */
const BOUNDS: Record<PersonColor, [number, number]> = { violet: [11.4, 52.8], lilac: [21.9, 66.4], coral: [39.6, 79.7], tangerine: [42.7, 89.9] };
/** Share of the shape (0–100) → mask line measured from the bottom of the whole icon. */
const maskLine = (c: PersonColor, share: number) => { const [top, bottom] = BOUNDS[c]; return Math.round((100 - bottom + (bottom - top) * share / 100) * 10) / 10; };
const pct = (p: TaktPart) => (p.total === 0 ? 100 : Math.round((p.done / p.total) * 100));

export function TaktKnot({ parts, size = 240, label, mutedOthers }: { parts: TaktPart[]; size?: number; label: string; mutedOthers?: string }) {
  const byColor = new Map(parts.map(p => [p.color, p]));
  const shown = parts.slice(0, 4);
  const complete = shown.length > 0 && shown.every(p => pct(p) === 100);
  const was = useRef(complete);
  useEffect(() => {
    if (complete && !was.current) { try { navigator.vibrate?.([30, 40, 60]); } catch { /* none */ } }
    was.current = complete;
  }, [complete]);
  return (
    <div className="fo-takt" style={{ width: size, height: size }} role="img" aria-label={label} data-complete={complete}>
      {LAYERS.map(c => {
        const p = byColor.get(c);
        const muted = !!p && mutedOthers !== undefined && p.id !== mutedOthers;
        const fill = !p ? 0 : muted ? 100 : pct(p);
        const src = taktLayerUrl(c);
        return (
          <span key={c} className="fo-takt__layer" data-empty={!p} data-muted={muted} style={{ ["--p" as string]: `${fill >= 100 ? 100 : fill <= 0 ? 0 : maskLine(c, fill)}%` } as CSSProperties}>
            {/* eslint-disable-next-line @next/next/no-img-element -- static layer of the original icon, also in the Pages export */}
            <img className="fo-takt__pale" src={src} alt="" width={size} height={size} decoding="async" />
            {/* eslint-disable-next-line @next/next/no-img-element -- static layer of the original icon, also in the Pages export */}
            <img className="fo-takt__full" src={src} alt="" width={size} height={size} decoding="async" />
          </span>
        );
      })}
    </div>
  );
}

/** Legend under the sign: name, colour, state; links to that person's tasks where given. */
export function TaktLegend({ parts }: { parts: TaktPart[] }) {
  return (
    <ul className="fo-takt-legend" aria-label="Aufgaben je Person öffnen">
      {parts.slice(0, 4).map(p => {
        const body = <><span className="fo-takt-legend__dot" style={{ ["--c" as string]: `var(--fo-person-${p.color})` } as CSSProperties} aria-hidden="true" />
          <span>{p.name}</span><small>{p.total === 0 ? "frei" : p.done >= p.total ? "fertig ✓" : `${p.done}/${p.total}`}</small>{p.href && <span className="fo-takt-legend__go" aria-hidden="true">Aufgaben ›</span>}</>;
        return <li key={p.id}>{p.href ? <Link href={p.href}>{body}</Link> : <span className="fo-takt-legend__static">{body}</span>}</li>;
      })}
    </ul>
  );
}
