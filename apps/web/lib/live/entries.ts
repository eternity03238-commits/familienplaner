"use client";
/** Writes for "Schnell eintragen" through the 0006 RPCs (validated + audited server-side), plus task reading. */
import { offlineTasks, saveTasks } from "./offline-cache.ts";
import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "../supabase/browser.ts";
import { berlinToUtc, type Draft } from "../quick/parse.ts";

/** Default end of a series: three months after the first day (the server allows up to twelve). */
export function defaultUntil(first: string): string {
  const [y, m, d] = first.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + 3, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}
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

/**
 * Saves a quick entry. A task for several people (the whole family, or both parents) becomes one task per person,
 * so everyone ticks off their own (migration 0023). Returns the ids created (task or series ids) for undo.
 */
export async function saveDraft(d: Draft, taskFor: string[] = [d.personId]): Promise<Result & { ids?: string[] }> {
  const until = d.repeat && d.date ? (d.until ?? defaultUntil(d.date)) : null;
  if (d.kind === "task") {
    const ids: string[] = [];
    for (const person of taskFor) {
      const r = d.repeat && d.date
        ? await rpc("add_task_series", { p_child: person, p_title: d.title, p_first_due: d.date, p_repeat: d.repeat, p_until: until })
        : await rpc("add_task", { p_child: person, p_title: d.title, p_due_on: d.date });
      if (!r.ok) return ids.length ? { ...r, message: `${r.message} (${ids.length} von ${taskFor.length} angelegt)` } : r;
      ids.push(r.id);
    }
    return { ok: true, id: ids[0], ids };
  }
  const args = {
    p_owner: d.personId, p_title: d.title, p_all_day: d.allDay,
    p_date: d.allDay ? d.date : null,
    p_starts_at: d.allDay ? null : berlinToUtc(d.date!, d.start!),
    p_ends_at: d.allDay ? null : berlinToUtc(d.date!, d.end!),
    p_location: null, p_for_family: d.forFamily
  };
  const res = await (d.repeat ? rpc("add_event_series", { ...args, p_repeat: d.repeat, p_until: until }) : rpc("add_event", args));
  if (!res.ok || !d.adultsOnly) return res;
  // "Eltern sehen es": widen from private to the grown-ups (whole series at once).
  const first = d.repeat ? await firstOfSeries(res.id) : res.id;
  if (first) { const r = await rpc("set_event_audience", { p_event: first, p_audience: "adults", p_whole_series: !!d.repeat }); if (!r.ok) return r; }
  return res;
}

async function firstOfSeries(series: string): Promise<string | null> {
  const sb = getSupabase();
  const { data } = (await sb?.from("calendar_events").select("id").eq("series_id", series).limit(1)) ?? { data: null };
  return data?.[0]?.id ?? null;
}

export type Audience = "private" | "adults" | "family";
export interface EventEdit { title: string; allDay: boolean; date: string; start: string | null; end: string | null; location: string; audience: Audience }
/** Saves changes to one manual event (Berlin wall-clock → UTC). */
export function updateEvent(id: string, e: EventEdit): Promise<Result> {
  return rpc("update_event", {
    p_event: id, p_title: e.title, p_all_day: e.allDay, p_date: e.allDay ? e.date : null,
    p_starts_at: e.allDay ? null : berlinToUtc(e.date, e.start!), p_ends_at: e.allDay ? null : berlinToUtc(e.date, e.end!),
    p_location: e.location, p_audience: e.audience
  });
}
export const setEventAudience = (id: string, audience: Audience, wholeSeries: boolean) =>
  rpc("set_event_audience", { p_event: id, p_audience: audience, p_whole_series: wholeSeries });
export const updateTask = (id: string, title: string, dueOn: string | null) => rpc("update_task", { p_task: id, p_title: title, p_due_on: dueOn });
export const deleteEvent = (id: string) => rpc("delete_event", { p_event: id });
export const deleteTask = (id: string) => rpc("delete_task", { p_task: id });
/** Deletes the series from today on; past and completed occurrences stay. */
export const deleteEventSeries = (series: string) => rpc("delete_event_series", { p_series: series });
export const deleteTaskSeries = (series: string) => rpc("delete_task_series", { p_series: series });
/** A child enters a task for itself (e.g. homework) or asks a parent (p_for = parent). */
export const addTaskByChild = (forPerson: string, title: string, dueOn: string | null, details?: string | null) =>
  rpc("add_task_by_child", { p_for: forPerson, p_title: title, p_due_on: dueOn, ...(details ? { p_details: details } : {}) });
export const planProject = (task: string, steps: { title: string; dueOn: string }[]) =>
  rpc("plan_project", { p_task: task, p_steps: steps.map(s => ({ title: s.title, due_on: s.dueOn })) });
/** A diary line that is an appointment (Wandertag …): all-day entry in the child's own calendar (0029). */
export const addEventByChild = (title: string, date: string, details?: string | null) =>
  rpc("add_event_by_child", { p_title: title, p_date: date, ...(details ? { p_details: details } : {}) });
/** A diary line that belongs to a test adds its topic; the learning plan is rebuilt (0025). */
export const addExamTopic = (event: string, topic: string) => rpc("add_exam_topic", { p_event: event, p_topic: topic });
/** A grown-up hands a task on to another family member (0024); a repeating one moves with all open copies. */
export const reassignTask = (task: string, to: string) => rpc("reassign_task", { p_task: task, p_to: to });
export const setTaskKind = (task: string, kind: "school" | "routine", wholeSeries = true) => rpc("set_task_kind", { p_task: task, p_kind: kind, p_whole_series: wholeSeries });
export const setSeriesDays = (series: string, rule: "daily" | "schoolnights" | "schooldays") => rpc("set_series_days", { p_series: series, p_rule: rule });
/** Ask the server for fresh school data (beste.schule); the one-minute tick fetches it. Rate-limited in the DB. */
export const requestSchoolRefresh = () => rpc("request_school_refresh", {});
export const setTaskDone = (id: string, done: boolean) => rpc("set_task_done", { p_task: id, p_done: done });

export interface Task { id: string; childId: string; title: string; dueOn: string | null; done: boolean; seriesId: string | null; recurrence: string | null;
  /** Who entered it (null for older entries) and whether a child did (provenance "child"). */
  createdBy: string | null; byChild: boolean;
  /** Study step of a class test's learning plan (migration 0014), else null. */
  planEventId: string | null; subject: string | null;
  /** Step of a project (migration 0015), else null. */
  parentTaskId: string | null;
  /** Where it came from: manual, child, beste_schule, learning_plan, project_step, photo … */
  source: string;
  /** 'school' | 'routine' set by parents (0018), else null; and when it was ticked off. */
  kind: string | null; doneAt: string | null;
  /** The full text from the homework diary (0028), shown below the short title. */
  details: string | null }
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
      // "*" keeps this working before and after migration 0010 (created_by_person_id is new there).
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      const { data, error } = offline ? { data: null, error: { message: "offline" } } : await sb.from("tasks").select("*").neq("status", "cancelled").order("due_on", { ascending: true, nullsFirst: false }).limit(300);
      // No network: a child device shows its own tasks from the offline copy (lib/live/offline-cache.ts).
      if (error) { const cached = offlineTasks(); if (alive) setState({ loading: false, tasks: (cached ?? []) as Task[] }); return; }
      if (alive) setState({ loading: false, tasks: (data ?? []).map(t => ({ id: t.id, childId: t.child_person_id, title: t.title, dueOn: t.due_on, done: t.status === "done",
        seriesId: t.series_id ?? null, recurrence: t.recurrence ?? null, createdBy: t.created_by_person_id ?? null, byChild: t.provenance === "child",
        planEventId: t.plan_event_id ?? null, subject: t.subject ?? null, parentTaskId: t.parent_task_id ?? null, source: t.provenance ?? "manual", kind: t.kind ?? null, doneAt: t.done_at ?? null, details: t.details ?? null })) });
      if (alive && data) saveTasks((data ?? []).map(t => ({ id: t.id, childId: t.child_person_id, title: t.title, dueOn: t.due_on, done: t.status === "done",
        seriesId: t.series_id ?? null, recurrence: t.recurrence ?? null, createdBy: t.created_by_person_id ?? null, byChild: t.provenance === "child",
        planEventId: t.plan_event_id ?? null, subject: t.subject ?? null, parentTaskId: t.parent_task_id ?? null, source: t.provenance ?? "manual", kind: t.kind ?? null, doneAt: t.done_at ?? null })));
    })();
    return () => { alive = false; };
  }, [tick]);
  return { ...state, reload };
}
