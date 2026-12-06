"use client";
/** Gefühlsbarometer (migration 0020): the child saves today's mood; guardians read moods (texts only if shared). */
import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "../supabase/browser.ts";
import { berlinDate } from "./google-client.ts";

export const MOODS = [
  { v: 1, face: "😢", label: "Schlecht" }, { v: 2, face: "🙁", label: "Nicht so gut" }, { v: 3, face: "😐", label: "Geht so" },
  { v: 4, face: "🙂", label: "Gut" }, { v: 5, face: "😄", label: "Super" }
] as const;
export const moodFace = (v: number | null | undefined) => MOODS.find(m => m.v === v)?.face ?? "–";

export interface MoodEntry { day: string; mood: number; shared: boolean; went_well: string | null; do_better: string | null; thoughts: string | null }

/** The child's own entry for today (null if none yet). */
export function useMyMoodToday() {
  const [entry, setEntry] = useState<MoodEntry | null | undefined>(undefined);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = getSupabase(); if (!sb) return;
      const { data } = await sb.from("mood_checkins").select("*").eq("day", berlinDate(new Date())).maybeSingle();
      if (alive) setEntry((data as MoodEntry | null) ?? null);
    })();
    return () => { alive = false; };
  }, [tick]);
  return { entry, reload };
}

export async function saveMood(mood: number, wentWell: string, doBetter: string, thoughts: string, shared: boolean) {
  const sb = getSupabase(); if (!sb) return false;
  const { error } = await sb.rpc("save_mood", { p_mood: mood, p_went_well: wentWell, p_do_better: doBetter, p_thoughts: thoughts, p_shared: shared });
  return !error;
}

/** Guardians: last days of one child. */
/** Moods of several children at once (one RPC per child inside one effect, so hooks stay stable). */
export function useChildrenMoods(children: string[], days = 30) {
  const key = children.join(",");
  const [moods, setMoods] = useState<Record<string, MoodEntry[]>>({});
  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = getSupabase(); if (!sb) return;
      const out: Record<string, MoodEntry[]> = {};
      for (const c of key ? key.split(",") : []) {
        const { data } = await sb.rpc("family_moods", { p_child: c, p_days: days });
        out[c] = (data as MoodEntry[] | null) ?? [];
      }
      if (alive) setMoods(out);
    })();
    return () => { alive = false; };
  }, [key, days]);
  return moods;
}

export function useChildMoods(child: string, days = 7) {
  const [moods, setMoods] = useState<MoodEntry[]>([]);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = getSupabase(); if (!sb) return;
      const { data } = await sb.rpc("family_moods", { p_child: child, p_days: days });
      if (alive) setMoods((data as MoodEntry[] | null) ?? []);
    })();
    return () => { alive = false; };
  }, [child, days]);
  return moods;
}
