"use client";
/** beste.schule in the parents' app (ADR-0011): connect per child, refresh, disconnect. */
import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "../supabase/browser.ts";
import { authed } from "./google-client.ts";

export interface BesteConnection { id: string; childId: string; account: string; status: string; lastSyncedAt: string | null; lastError: string | null }

export function useBesteConnections() {
  const [state, setState] = useState<{ loading: boolean; items: BesteConnection[] }>({ loading: true, items: [] });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data } = (await getSupabase()?.from("integration_connections").select("id, child_person_id, external_account_ref, status, last_synced_at, last_error")
        .eq("provider", "beste_schule").is("revoked_at", null)) ?? { data: null };
      if (alive) setState({ loading: false, items: (data ?? []).map(c => ({ id: c.id, childId: c.child_person_id, account: c.external_account_ref ?? "", status: c.status, lastSyncedAt: c.last_synced_at, lastError: c.last_error })) });
    })();
    return () => { alive = false; };
  }, [tick]);
  return { ...state, reload: useCallback(() => setTick(t => t + 1), []) };
}

export async function startBeste(childId: string): Promise<string | null> {
  const r = await authed("/api/beste/start", { child: childId });
  const url = (r.data as { url?: unknown }).url;
  if (r.ok && typeof url === "string" && url.startsWith("https://beste.schule/")) { window.location.assign(url); return null; }
  return r.data.error ?? "Das hat nicht geklappt. Bitte noch einmal versuchen.";
}
export async function syncBesteNow(): Promise<{ ok: boolean; reconnect: boolean; message?: string }> {
  const r = await authed("/api/beste/sync");
  const results = (r.data as { results?: { ok: boolean; reconnect?: boolean }[] }).results ?? [];
  if (r.ok) window.dispatchEvent(new Event("familyos:changed"));
  return { ok: r.ok && results.every(x => x.ok), reconnect: results.some(x => x.reconnect), message: r.ok ? undefined : r.data.error };
}
export async function disconnectBeste(id: string): Promise<string | null> {
  const r = await authed("/api/beste/disconnect", { connection: id });
  return r.ok ? null : r.data.error ?? "Trennen hat nicht geklappt.";
}

/** Refresh school data in the background when the parents open the app and the last import is older than 2 hours. */
export function useAutoBesteSync() {
  useEffect(() => {
    let done = false;
    void (async () => {
      const { data } = (await getSupabase()?.from("integration_connections").select("last_synced_at, status").eq("provider", "beste_schule").is("revoked_at", null)) ?? { data: null };
      const stale = (data ?? []).some(c => c.status !== "reauth_required" && (!c.last_synced_at || Date.now() - Date.parse(c.last_synced_at) > 2 * 3600_000));
      if (stale && !done) { done = true; await syncBesteNow(); }
    })();
  }, []);
}
