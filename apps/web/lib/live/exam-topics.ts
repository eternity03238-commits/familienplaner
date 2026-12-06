"use client";
/** The full topic of tests (0024/0026: from beste.schule and the homework diary), by calendar event id. */
import { useEffect, useState } from "react";
import { getSupabase } from "../supabase/browser.ts";
import { useOnChange } from "./entries.ts";

export function useExamTopics(eventIds: string[]): Record<string, string> {
  const key = [...new Set(eventIds)].sort().join(",");
  const [topics, setTopics] = useState<Record<string, string>>({});
  const [tick, setTick] = useState(0);
  useOnChange(() => setTick(t => t + 1));
  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = getSupabase(); if (!sb || !key) return;
      const { data } = await sb.from("calendar_events").select("id,topic").in("id", key.split(","));
      if (alive && data) setTopics(Object.fromEntries(data.filter(e => e.topic).map(e => [e.id as string, e.topic as string])));
    })();
    return () => { alive = false; };
  }, [key, tick]);
  return topics;
}

/** "A · B, C · D" → ["A", "B, C", "D"]: the parts of a merged topic, each as one line. */
export const topicParts = (topic: string) => topic.split(/\s·\s/).map(s => s.trim()).filter(Boolean);
