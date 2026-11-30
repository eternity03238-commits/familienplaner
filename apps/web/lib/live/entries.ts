"use client";
/** Writes for "Schnell eintragen" through the 0006 RPCs (validated + audited server-side), plus task reading. */
import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "../supabase/browser.ts";
import { berlinToUtc, type Draft } from "../quick/parse.ts";
import { explain } from "../setup/backend.ts";

/** Tells every list on the page to reload after a change. */
export const CHANGED = "familyos:changed";
export const announceChange = () => window.dispatchEvent(new Event(CHANGED));
export function useOnChange(fn: () => void) {
  useEffect(() => { window.addEventListener(CHANGED, fn); return () => window.removeEventListener(CHANGED, fn); }, [fn]);
}

type Result = { ok: true; id: string } | { ok: false; message: string };
async function rpc(name: string, args: Record<string, unknown>): Promise<Result> {
  const sb = getSupabase();
  if (!sb) return { ok: false, message: "Nicht verbunden." };
  try {
    const { data, error } = await sb.rpc(name, args);
    if (error) return { ok: false, message: explain(error) };
    return { ok: true, id: String(data ?? "") };
  } catch (e) { return { ok: false, message: explain(e) }; }
}

export function saveDraft(d: Draft): Promise<Result> {
  if (d.kind === "task") return rpc("add_task", { p_child: d.personId, p_title: d.title, p_due_on: d.date });
  return rpc("add_event", {
    p_owner: d.personId, p_title: d.title, p_all_day: d.allDay,
    p_date: d.allDay ? d.date : null,
    p_starts_at: d.allDay ? null : berlinToUtc(d.date!, d.start!),
    p_ends_at: d.allDay ? null : berlinToUtc(d.date!, d.end!),
    p_location: null, p_for_family: d.forFamily
  });
}
export const deleteEvent = (id: string) => rpc("delete_event", { p_event: id });
export const deleteTask = (id: string) => rpc("delete_task", { p_task: id });
export const setTaskDone = (id: string, done: boolean) => rpc("set_task_done", { p_task: id, p_done: done });

export interface Task { id: string; childId: string; title: string; dueOn: string | null; done: boolean }
export function useTasks() {
  const [state, setState] = useState<{ loading: boolean; tasks: Task[] }>({ loading: true, tasks: [] });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(t => t + 1), []);
  useOnChange(reload);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = getSupabase();
      if (!sb) return;
      const { data } = await sb.from("tasks").select("id, child_person_id, title, due_on, status").neq("status", "cancelled").order("due_on", { ascending: true, nullsFirst: false }).limit(300);
      if (alive) setState({ loading: false, tasks: (data ?? []).map(t => ({ id: t.id, childId: t.child_person_id, title: t.title, dueOn: t.due_on, done: t.status === "done" })) });
    })();
    return () => { alive = false; };
  }, [tick]);
  return { ...state, reload };
}
