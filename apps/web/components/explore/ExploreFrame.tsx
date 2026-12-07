"use client";
import { useEffect, useState, type ReactNode } from "react";
import { CalendarCheck, GraduationCap, House, Trophy, Users } from "lucide-react";
import { AppFrame } from "../AppFrame.tsx";
import { ExploreProvider } from "./ExploreState.tsx";
import { Notice } from "./Notice.tsx";
import { LIVE, useLiveSession, type LiveFamily } from "../../lib/live/session.ts";
import { LiveExplore, LiveExploreAs } from "../live/LiveExplore.tsx";
import { Skeleton } from "../EmptyState.tsx";

/* Navigation wie im Konzept (SPEC: Heute / Planer / Lernen / Erfolge / Familie). Alte Adressen bleiben gültig:
   /explore/schule ist der Planer, /explore/missionen und /explore/kalender gehören zu Heute, /explore/profil zu Familie. */
const nav = [
  { href: "/explore", label: "Heute", Icon: House, also: ["/explore/missionen", "/explore/kalender"] },
  { href: "/explore/schule", label: "Planer", Icon: CalendarCheck, also: ["/explore/projekt"] },
  { href: "/explore/lernen", label: "Lernen", Icon: GraduationCap },
  { href: "/explore/erfolge", label: "Erfolge", Icon: Trophy },
  { href: "/explore/profil", label: "Familie", Icon: Users }
];
/** Live build: the child view stays an example until a child device is paired (next step), and says so. */
const LIVE_NOTE = "Beispielansicht. Die echte Kinderansicht erscheint auf dem Gerät eures Kindes: Familie → Geräte der Kinder → Gerät verbinden.";
export function ExploreFrame({ children }: { children: ReactNode }) {
  const { state } = useLiveSession();
  const me = state.kind === "ready" ? state.family.members.find(m => m.isMe) : undefined;
  // A paired child device sees its own real day (never demo data, never the demo banner).
  if (state.kind === "ready" && me?.role === "child") return <AppFrame role="child" nav={nav} demoNote={null} hideSwitch><OfflineReady />
    {state.offline && <p className="fo-offline-note" role="status">Kein Netz – du siehst deine gespeicherten Aufgaben. Abhaken und Eintragen geht wieder, sobald du online bist.</p>}
    <LiveExplore family={state.family} /></AppFrame>;
  // Parents signed in: the real view of one of their children, read-only (Kinderansicht). Demo only without children.
  const kids = state.kind === "ready" ? state.family.members.filter(m => m.role === "child") : [];
  if (state.kind === "ready" && kids.length > 0) return <AppFrame role="child" nav={nav} demoNote={null}>
    <ParentPreview family={state.family} /></AppFrame>;
  if (LIVE && state.kind === "loading") return <AppFrame role="child" nav={nav} demoNote={null}><Skeleton lines={3} label="Wird geladen" /></AppFrame>;
  return <ExploreProvider><AppFrame role="child" nav={nav} demoNote={LIVE ? LIVE_NOTE : undefined}><Notice />{children}</AppFrame></ExploreProvider>;
}

/** Child devices: register the service worker so the app shell also opens without network (public/sw.js). */
function OfflineReady() {
  useEffect(() => { try { if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {}); } catch { /* ignore */ } }, []);
  return null;
}

const PICK = "familyos.viewas.v1";
/** Kinderansicht für Eltern: oben das Kind wählen, darunter genau seine Ansicht – nur zum Anschauen. */
function ParentPreview({ family }: { family: LiveFamily }) {
  const kids = family.members.filter(m => m.role === "child");
  const [pick, setPick] = useState(() => { try { return localStorage.getItem(PICK); } catch { return null; } });
  const child = kids.find(k => k.personId === pick) ?? kids[0];
  const choose = (id: string) => { setPick(id); try { localStorage.setItem(PICK, id); } catch { /* only this visit */ } };
  return <>
    {kids.length > 1 && <div className="fo-viewas-pick" role="group" aria-label="Wessen Ansicht?">
      {kids.map(k => <button key={k.personId} type="button" aria-pressed={k.personId === child.personId} onClick={() => choose(k.personId)}>{k.name}</button>)}
    </div>}
    <LiveExploreAs family={family} childId={child.personId} />
  </>;
}
