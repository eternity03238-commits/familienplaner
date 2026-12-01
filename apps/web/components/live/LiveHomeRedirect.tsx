"use client";
/** Live build: "/" (also the home-screen app start) goes straight to the right view instead of the demo landing page. */
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useLiveSession } from "../../lib/live/session.ts";

export function LiveHomeRedirect() {
  const router = useRouter();
  const { state } = useLiveSession();
  useEffect(() => {
    if (state.kind === "loading") return;
    if (state.kind === "ready") router.replace(state.family.members.find(m => m.isMe)?.role === "child" ? "/explore" : "/command");
    else if (state.kind !== "error") router.replace("/einrichten");
  }, [state, router]);
  return <main className="fo-live" style={{ padding: 24 }}><p role="status">{state.kind === "error" ? "FamilyOS ist gerade nicht erreichbar. Bitte Internet prüfen und neu öffnen." : "FamilyOS wird geöffnet …"}</p></main>;
}
