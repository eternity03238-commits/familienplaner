/**
 * beste.schule journal lessons → familyOS items (ADR-0011). Pure: no IO.
 * Only notes of type "Hausaufgabe" (due on the lesson's date) and "Klassenarbeit" are used; the same entry in a
 * double period counts once; everything else (lesson content, grades,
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
/** "Sonstige Leistung" is usually an announced short test (checked with the family). Only subject and date are used –
 *  never its text, which could carry a grade. */
const TEST = /^sonstige leistung/i;
const ymd = (s: string) => s.slice(0, 10);
const firstLine = (s?: string | null) => (s ?? "").split(/\r?\n/).map(x => x.trim()).find(Boolean)?.replace(/\s+/g, " ") ?? "";
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

export function mapLessons(raw: unknown[], today: string): BesteItem[] {
  const lessons = raw.map(l => Lesson.safeParse(l)).filter(r => r.success).map(r => r.data!).filter(l => l.day?.date);
  const out: BesteItem[] = [];
  const seen = new Set<string>();
  for (const l of lessons) {
    const date = ymd(l.day!.date);
    const subject = (l.subject?.name ?? l.subject?.local_id ?? "").trim().slice(0, 60) || null;
    for (const n of l.notes ?? []) {
      const type = n.type?.name ?? "";
      const text = firstLine(n.description);
      if (HOMEWORK.test(type)) {
        // The school enters homework at the lesson it is due for (checked with the family: past weeks' homework
        // appeared a week too late with "next lesson"), so the lesson date is the due date.
        if (date < today) continue;
        const title = `${subject ? `${subject}: ` : ""}${text || "Hausaufgabe"}`.slice(0, 200);
        const id = `hw:${n.id}`, same = `hw|${title.toLowerCase()}|${date}`;
        if (seen.has(id) || seen.has(same)) continue; seen.add(id); seen.add(same);
        out.push({ external_id: id, kind: "homework", version: hash(`${title}|${date}`), title, subject, date });
      } else if (TEST.test(type)) {
        if (date < today) continue;
        const title = `Test${subject ? ` ${subject}` : ""}`;
        const id = `ex:${n.id}`, same = `ex|${subject ?? ""}|${date}`;
        if (seen.has(id) || seen.has(same)) continue; seen.add(id); seen.add(same);
        out.push({ external_id: id, kind: "exam", version: hash(`${title}|${date}`), title, subject, date });
      } else if (EXAM.test(type)) {
        if (date < today) continue;
        const title = `${type.trim() || "Klassenarbeit"}${subject ? ` ${subject}` : ""}${text ? `: ${text}` : ""}`.slice(0, 200);
        const id = `ex:${n.id}`, same = `ex|${subject ?? ""}|${date}`;
        if (seen.has(id) || seen.has(same)) continue; seen.add(id); seen.add(same);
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
