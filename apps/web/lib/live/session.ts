"use client";
/**
 * Live session for the parent views. Build-time decision between preview (no Supabase configured) and live.
 * Reads only through RLS (my_family RPC); nothing here can see another family.
 */
import { clearOffline, offlineFamily, saveFamily } from "./offline-cache.ts";
import { useCallback, useEffect, useState } from "react";
import { getSupabase, supabaseConfig } from "../supabase/browser.ts";

export const LIVE = supabaseConfig() !== null;

export interface Member { personId: string; name: string; role: "adult" | "guardian" | "child"; isMe: boolean }
export interface LiveFamily { familyId: string; familyName: string; members: Member[] }
export type LiveState =
  | { kind: "preview" }
  | { kind: "loading" }
  | { kind: "signedOut" }
  | { kind: "noFamily"; email: string }
  | { kind: "ready"; email: string; family: LiveFamily; offline?: boolean }
  | { kind: "error" };

export function toFamily(rows: { family_id: string; family_name: string; person_id: string; display_name: string; role: string; is_me: boolean }[]): LiveFamily | null {
  if (!rows.length) return null;
  return {
    familyId: rows[0].family_id,
    familyName: rows[0].family_name,
    members: rows.map(r => ({ personId: r.person_id, name: r.display_name, role: r.role as Member["role"], isMe: r.is_me }))
  };
}

export function useLiveSession(): { state: LiveState; signOut: () => Promise<void>; reload: () => void } {
  const [state, setState] = useState<LiveState>(LIVE ? { kind: "loading" } : { kind: "preview" });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    let alive = true;
    const load = async () => {
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      const { data: auth, error: authErr } = offline ? { data: { user: null }, error: null } : await sb.auth.getUser();
      let user = auth.user;
      // No network: the session on this device still says who is signed in (offline start for child devices).
      if (!user && (offline || authErr?.name === "AuthRetryableFetchError")) user = (await sb.auth.getSession()).data.session?.user ?? null;
      if (!alive) return;
      if (!user) { clearOffline(); setState({ kind: "signedOut" }); return; }
      const { data, error } = offline ? { data: null, error: { message: "offline" } } : await sb.rpc("my_family");
      if (!alive) return;
      if (error) {
        const cached = offlineFamily(user.id);
        setState(cached ? { kind: "ready", email: user.email ?? "", family: cached, offline: true } : { kind: "error" });
        return;
      }
      const family = toFamily(data ?? []);
      if (family) saveFamily(user.id, family); else clearOffline();
      setState(family ? { kind: "ready", email: user.email ?? "", family } : { kind: "noFamily", email: user.email ?? "" });
    };
    void load();
    const { data: sub } = sb.auth.onAuthStateChange(event => { if (event === "SIGNED_OUT") clearOffline(); if (event === "SIGNED_OUT" || event === "SIGNED_IN") void load(); });
    const online = () => void load();
    window.addEventListener("online", online);
    return () => { alive = false; sub.subscription.unsubscribe(); window.removeEventListener("online", online); };
  }, [tick]);

  const signOut = useCallback(async () => { clearOffline(); await getSupabase()?.auth.signOut(); }, []);
  const reload = useCallback(() => setTick(t => t + 1), []);
  return { state, signOut, reload };
}
