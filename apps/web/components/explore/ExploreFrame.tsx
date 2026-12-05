"use client";
import type { ReactNode } from "react";
import { CalendarDays, House, Layers3, UserRound, Zap } from "lucide-react";
import { AppFrame } from "../AppFrame.tsx";
import { ExploreProvider } from "./ExploreState.tsx";
import { Notice } from "./Notice.tsx";
import { LIVE, useLiveSession } from "../../lib/live/session.ts";
import { LiveExplore } from "../live/LiveExplore.tsx";
import { Skeleton } from "../EmptyState.tsx";

const nav = [
  { href: "/explore", label: "Mein Tag", Icon: House },
  { href: "/explore/kalender", label: "Kalender", Icon: CalendarDays },
  { href: "/explore/missionen", label: "Missionen", Icon: Zap },
  { href: "/explore/projekt", label: "Projekte", Icon: Layers3 },
  { href: "/explore/profil", label: "Profil", Icon: UserRound }
];
/** Live build: the child view stays an example until a child device is paired (next step), and says so. */
const LIVE_NOTE = "Beispielansicht. Die echte Kinderansicht erscheint auf dem Gerät eures Kindes: Profil → Geräte der Kinder → Gerät verbinden.";
export function ExploreFrame({ children }: { children: ReactNode }) {
  const { state } = useLiveSession();
  const me = state.kind === "ready" ? state.family.members.find(m => m.isMe) : undefined;
  // A paired child device sees its own real day (never demo data, never the demo banner).
  if (state.kind === "ready" && me?.role === "child") return <AppFrame role="child" nav={nav} demoNote={null} hideSwitch><LiveExplore family={state.family} /></AppFrame>;
  if (LIVE && state.kind === "loading") return <AppFrame role="child" nav={nav} demoNote={null}><Skeleton lines={3} label="Wird geladen" /></AppFrame>;
  return <ExploreProvider><AppFrame role="child" nav={nav} demoNote={LIVE ? LIVE_NOTE : undefined}><Notice />{children}</AppFrame></ExploreProvider>;
}
