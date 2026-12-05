/**
 * beste.schule journal lessons → familyOS items (ADR-0011). Pure: no IO.
 * Only notes of type "Hausaufgabe" and "Klassenarbeit" are used; everything else (lesson content, grades,
 * substitution notes, teacher names, rooms) is ignored and never leaves this function.
 */
import { z } from "zod";

const Note = z.object({ id: z.union([z.number(), z.string()]), description: z.string().nullish(), type: z.object({ name: z.string().nullish() }).nullish() });
export const Lesson = z.object({
  id: z.union([z.number(), z.string()]).nullish(),
  subject: z.object({ id: z.union([z.number(), z.string()]).nullish(), local_id: z.string().nullish(), name: z.string().nullish() }).nullish(),
  notes: z.array(Note).nullish(),
  day: z.object({ date: z.string() }).nullish()
}).passthrough();
export type Lesson = z.infer<typeof Lesson>;

export interface BesteItem { external_id: string; kind: "homework" | "exam"; version: string; title: string; subject: string | null; date: string }

const HOMEWORK = /^hausaufgabe/i, EXAM = /^(klassenarbeit|klausur|leistungskontrolle|test)/i;
const ymd = (s: string) => s.slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const firstLine = (s?: string | null) => (s ?? "").split(/\r?\n/).map(x => x.trim()).find(Boolean)?.replace(/\s+/g, " ") ?? "";
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

export function mapLessons(raw: unknown[], today: string): BesteItem[] {
  const lessons = raw.map(l => Lesson.safeParse(l)).filter(r => r.success).map(r => r.data!).filter(l => l.day?.date);
  // Dates on which each subject is taught, to find "the next lesson" as homework due date.
  const bySubject = new Map<string, string[]>();
  for (const l of lessons) {
    const key = String(l.subject?.id ?? l.subject?.name ?? "");
    if (!key) continue;
    bySubject.set(key, [...(bySubject.get(key) ?? []), ymd(l.day!.date)]);
  }
  for (const v of bySubject.values()) v.sort();
  const out: BesteItem[] = [];
  const seen = new Set<string>();
  for (const l of lessons) {
    const date = ymd(l.day!.date);
    const subject = (l.subject?.name ?? l.subject?.local_id ?? "").trim().slice(0, 60) || null;
    for (const n of l.notes ?? []) {
      const type = n.type?.name ?? "";
      const text = firstLine(n.description);
      if (HOMEWORK.test(type)) {
        const key = String(l.subject?.id ?? l.subject?.name ?? "");
        const next = (bySubject.get(key) ?? []).find(d => d > date) ?? addDays(date, 7);
        if (next < today) continue;
        const id = `hw:${n.id}`;
        if (seen.has(id)) continue; seen.add(id);
        const title = `${subject ? `${subject}: ` : ""}${text || "Hausaufgabe"}`.slice(0, 200);
        out.push({ external_id: id, kind: "homework", version: hash(`${title}|${next}`), title, subject, date: next });
      } else if (EXAM.test(type)) {
        if (date < today) continue;
        const id = `ex:${n.id}`;
        if (seen.has(id)) continue; seen.add(id);
        const title = `${type.trim() || "Klassenarbeit"}${subject ? ` ${subject}` : ""}${text ? `: ${text}` : ""}`.slice(0, 200);
        out.push({ external_id: id, kind: "exam", version: hash(`${title}|${date}`), title, subject, date });
      }
    }
  }
  return out.slice(0, 500);
}

/** Which beste.schule student belongs to the family child: same first name, or the only one. */
export function pickStudent(students: { id: number | string; forename?: string | null; nickname?: string | null }[], childName: string): string | null {
  const name = childName.trim().toLowerCase();
  const match = students.filter(s => [s.forename, s.nickname].some(v => (v ?? "").trim().toLowerCase().split(/\s+/)[0] === name));
  if (match.length === 1) return String(match[0].id);
  return students.length === 1 ? String(students[0].id) : null;
}
