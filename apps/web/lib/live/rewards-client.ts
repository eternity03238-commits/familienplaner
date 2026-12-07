"use client";
/** Sterne und Wunschziele (migration 0022). All checks are server-side; this only reads and calls RPCs. */
import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "../supabase/browser.ts";
import { explain } from "../setup/backend.ts";
import { useOnChange } from "./entries.ts";
import { useViewAs } from "./view-as.ts";

export interface Goal { id: string; child_person_id: string | null; title: string; kind: "stars" | "takt_days"; target: number | null; status: string; progress: number; proposed: boolean }
export interface Stars { total: number; week: number; today: number }
type R = { ok: true } | { ok: false; message: string };

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<{ ok: true; data: T } | { ok: false; message: string }> {
  const sb = getSupabase();
  if (!sb) return { ok: false, message: "Nicht verbunden." };
  const { data, error } = await sb.rpc(name, args);
  return error ? { ok: false, message: explain(error) } : { ok: true, data: data as T };
}

export function useGoals() {
  const viewAs = useViewAs();
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(t => t + 1), []);
  useOnChange(reload);
  useEffect(() => { let alive = true; void rpc<Goal[]>("my_reward_goals").then(r => { if (alive) setGoals(r.ok ? r.data : []); }); return () => { alive = false; }; }, [tick]);
  // Kinderansicht für Eltern: nur die Ziele dieses Kindes und die der ganzen Familie.
  return { goals: viewAs && goals ? goals.filter(g => !g.child_person_id || g.child_person_id === viewAs) : goals, reload };
}
export function useStars(child: string) {
  const [stars, setStars] = useState<Stars | null>(null);
  const [tick, setTick] = useState(0);
  useOnChange(useCallback(() => setTick(t => t + 1), []));
  useEffect(() => { let alive = true; void rpc<Stars[]>("star_summary", { p_child: child }).then(r => { if (alive) setStars(r.ok ? r.data[0] ?? null : null); }); return () => { alive = false; }; }, [child, tick]);
  return stars;
}
const done = (r: { ok: boolean; message?: string }): R => (r.ok ? { ok: true } : { ok: false, message: r.message ?? "" });
export const createGoal = async (child: string | null, title: string, kind: Goal["kind"], target: number) => done(await rpc("create_reward_goal", { p_child: child, p_title: title, p_kind: kind, p_target: target }));
export const proposeWish = async (title: string) => done(await rpc("propose_reward", { p_title: title }));
export const decideWish = async (goal: string, accept: boolean, kind: Goal["kind"] = "stars", target: number | null = null) => done(await rpc("decide_reward", { p_goal: goal, p_accept: accept, p_kind: kind, p_target: target }));
export const redeemGoal = async (goal: string) => done(await rpc("redeem_reward", { p_goal: goal }));
export const closeGoal = async (goal: string, redeemed: boolean) => done(await rpc("close_reward", { p_goal: goal, p_redeemed: redeemed }));
export const unit = (g: Goal) => (g.kind === "takt_days" ? "Takt-Tage" : "Sterne");
