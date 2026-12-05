"use client";
/** Child's own look + world (migration 0016), loaded from the person row and mirrored into display prefs. */
import { useEffect, useState } from "react";
import { getSupabase } from "../supabase/browser.ts";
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
