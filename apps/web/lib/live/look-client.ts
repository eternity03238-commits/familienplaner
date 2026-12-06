"use client";
/** Child's own look + world (migration 0016), loaded from the person row and mirrored into display prefs. */
import { useEffect, useState } from "react";
import { getSupabase } from "../supabase/browser.ts";
import { useOnChange } from "./entries.ts";
import { familyColors, type PersonColor } from "./takt.ts";
import { LOOKS, usePrefs, type Look } from "../../components/Prefs.tsx";
export type World = "observatory" | "volcano";

export function usePersonLook(personId: string) {
  const { setLook } = usePrefs();
  const [world, setWorld] = useState<World>("observatory");
  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = getSupabase();
      if (!sb) return;
      const { data } = await sb.from("persons").select("*").eq("id", personId).maybeSingle();
      if (!alive || !data) return;
      if (data.look && LOOKS.includes(data.look)) setLook(data.look as Look);
      if (data.world === "volcano" || data.world === "observatory") setWorld(data.world);
    })();
    return () => { alive = false; };
  }, [personId, setLook]);
  return { world, setWorld };
}

export async function savePersonLook(personId: string, look: Look, world: World) {
  const sb = getSupabase();
  if (!sb) return false;
  const { error } = await sb.rpc("set_person_look", { p_person: personId, p_look: look, p_world: world });
  return !error;
}

/** The colour each child picked (migration 0016), read from the person rows guardians may see. */
export function usePeopleLooks(ids: string[]) {
  const key = ids.join(",");
  const [looks, setLooks] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = getSupabase();
      if (!sb || !key) return;
      const { data } = await sb.from("persons").select("*").in("id", key.split(","));
      if (alive && data) setLooks(Object.fromEntries(data.filter(p => p.look).map(p => [p.id as string, p.look as string])));
    })();
    return () => { alive = false; };
  }, [key]);
  return looks;
}

/** Everyone's Takt colour: picked ones (0024) first, then the children's looks, then the defaults. */
export function useTaktColors(members: { personId: string; role: string }[]) {
  const looks = usePeopleLooks(members.filter(m => m.role === "child").map(m => m.personId));
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [tick, setTick] = useState(0);
  useOnChange(() => setTick(t => t + 1));
  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = getSupabase(); if (!sb) return;
      const { data } = await sb.rpc("family_takt_colors");
      if (alive && Array.isArray(data)) setChosen(Object.fromEntries((data as { person_id: string; color: string }[]).map(r => [r.person_id, r.color])));
    })();
    return () => { alive = false; };
  }, [tick]);
  return { colors: familyColors(members, looks, chosen) as Record<string, PersonColor>, chosen };
}

/** Pick a colour (null = automatic). "taken" when someone else in the family already has it. */
export async function saveTaktColor(personId: string, color: PersonColor | null): Promise<"ok" | "taken" | "error"> {
  const sb = getSupabase(); if (!sb) return "error";
  const { error } = await sb.rpc("set_takt_color", { p_person: personId, p_color: color });
  return !error ? "ok" : error.code === "23505" ? "taken" : "error";
}
