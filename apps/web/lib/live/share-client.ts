"use client";
/** Patchwork shares (migration 0017): invite, list, revoke (guardians) and accept/list (accompanying adults). */
import { getSupabase } from "../supabase/browser.ts";
import { explain } from "../setup/backend.ts";

export type ShareArea = "tasks" | "exams" | "schedule";
export const AREA_LABEL: Record<ShareArea, string> = { tasks: "Hausaufgaben, Lernpläne und Projekte", exams: "Klassenarbeiten", schedule: "Termine des Kindes" };
export interface Share { personId: string; name: string; scopes: string[]; canWrite: boolean; until: string | null }

/** Share links carry the token in the fragment (never sent to a server or log). */
export const shareLink = (origin: string, token: string) => `${origin}/begleiten/#freigabe=${encodeURIComponent(token)}`;
export function readShareToken(hash: string): string | null {
  const m = /(?:^#|&)freigabe=([A-Za-z0-9_=-]{16,80})(?:&|$)/.exec(hash);
  return m ? decodeURIComponent(m[1]) : null;
}

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  const sb = getSupabase();
  if (!sb) return { ok: false, message: "Nicht verbunden." };
  const { data, error } = await sb.rpc(name, args);
  return error ? { ok: false, message: explain(error) } : { ok: true, data: data as T };
}

export function createShare(child: string, areas: ShareArea[], write: boolean, until: string | null) {
  // Projects live in tasks; learning plans too. "school" is added by the server so the name is visible.
  const scopes = [...new Set(areas.flatMap(a => (a === "tasks" ? ["tasks", "projects"] : [a])))];
  return rpc<string>("create_child_share", { p_child: child, p_scopes: scopes, p_write: write, p_until: until });
}
type Row = { grantee_person_id?: string; grantee_name?: string; child_person_id?: string; child_name?: string; scopes: string[]; can_write: boolean; until: string | null };
const toShare = (r: Row): Share => ({ personId: (r.grantee_person_id ?? r.child_person_id)!, name: (r.grantee_name ?? r.child_name)!, scopes: r.scopes, canWrite: r.can_write, until: r.until });
export const listShares = async (child: string) => { const r = await rpc<Row[]>("child_shares", { p_child: child }); return r.ok ? r.data.map(toShare) : []; };
export const revokeShare = (child: string, grantee: string) => rpc<number>("revoke_child_share", { p_child: child, p_grantee: grantee });
export const acceptShare = (token: string, myName: string | null) => rpc<string>("accept_child_share", { p_token: token, p_my_name: myName });
export const mySharedChildren = async () => { const r = await rpc<Row[]>("my_shared_children"); return r.ok ? r.data.map(toShare) : []; };
