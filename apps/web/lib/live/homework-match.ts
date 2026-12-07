/**
 * Abgleich der Foto-Vorschläge (Hausaufgabenheft) mit dem, was schon da ist (pure, no IO):
 * - "Test lernen – Maßstab, Atlas …" passt zu einem Test/einer Klassenarbeit (Lernplan aus beste.schule) im selben
 *   Fach um denselben Tag → kein neuer Eintrag, das Thema ergänzt den Lernplan ("exam").
 * - Gleiche Hausaufgabe (Fach, Tag ±1, ähnliche Wörter) steht schon da, aus beste.schule oder einem früheren Foto
 *   → nicht noch einmal ("duplicate").
 * - Sonst → neue Aufgabe ("new").
 */
export interface Proposal { title: string; dueOn: string | null; details?: string | null; isEvent?: boolean }
export interface ExistingTask { id: string; title: string; dueOn: string | null; done: boolean; subject?: string | null; planEventId?: string | null; source?: string }
export interface ExamPlan { eventId: string; subject: string; testDay: string }
export type Match =
  | { kind: "new" }
  | { kind: "duplicate"; taskId: string; title: string }
  | { kind: "exam"; eventId: string; subject: string; testDay: string; topic: string };

const SUBJECTS: [RegExp, string][] = [
  [/^(mathe|mathematik|ma)\b/i, "mathematik"], [/^(deutsch|de|deu)\b/i, "deutsch"], [/^(englisch|en|eng)\b/i, "englisch"],
  [/^(geo|geographie|geografie|erdkunde|ek)\b/i, "geographie"], [/^(geschichte|ges|gesch|ge)\b/i, "geschichte"],
  [/^(bio|biologie)\b/i, "biologie"], [/^(physik|ph)\b/i, "physik"], [/^(chemie|ch)\b/i, "chemie"],
  [/^(musik|mu)\b/i, "musik"], [/^(kunst|ku)\b/i, "kunst"], [/^(ethik|eth)\b/i, "ethik"], [/^(reli|religion)\b/i, "religion"],
  [/^(franz|französisch|frz)\b/i, "französisch"], [/^(latein|lat)\b/i, "latein"], [/^(informatik|info|inf)\b/i, "informatik"],
  [/^(nawi|nat|naturwissenschaften?)\b/i, "naturwissenschaft"], [/^(sport|spo)\b/i, "sport"], [/^(wth|wirtschaft)\b/i, "wirtschaft"],
];
/** "Mathe: S. 34" → "mathematik"; "Geographie" → "geographie". */
export function subjectOf(text: string | null | undefined): string | null {
  const t = (text ?? "").trim();
  for (const [re, name] of SUBJECTS) if (re.test(t)) return name;
  return null;
}
const EXAM_WORDS = /\b(test|klassenarbeit|arbeit|klausur|lernkontrolle|lk|kontrolle|vokabeltest|lzk)\b/i;
const STOP = new Set(["und", "oder", "die", "der", "das", "den", "dem", "ein", "eine", "zu", "bis", "mit", "für", "im", "in", "an", "auf", "s", "nr", "seite", "lernen", "üben", "machen"]);
const words = (s: string) => new Set(s.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ").split(/\s+/).filter(w => w.length > 1 && !STOP.has(w)));
export function similarity(a: string, b: string): number {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let both = 0; for (const w of A) if (B.has(w)) both++;
  return both / Math.min(A.size, B.size);
}
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000);

/** The topic part of "Geo: Test lernen – Maßstab, Atlas" → "Maßstab, Atlas". */
export function topicOf(title: string): string {
  const afterSubject = title.includes(":") ? title.slice(title.indexOf(":") + 1) : title;
  const dash = afterSubject.search(/\s[–-]\s|:\s/);
  const t = (dash >= 0 ? afterSubject.slice(dash).replace(/^\s*[–:-]\s*/, "") : afterSubject.replace(EXAM_WORDS, "").replace(/\blernen\b/i, "")).trim();
  return t.replace(/\s+/g, " ").slice(0, 2000);
}

export function matchProposal(p: Proposal, tasks: ExistingTask[], exams: ExamPlan[], earlier: Proposal[] = []): Match {
  const subj = subjectOf(p.title);
  if (EXAM_WORDS.test(p.title)) {
    const exam = exams.find(e => subjectOf(e.subject) === subj && subj !== null && (p.dueOn === null || Math.abs(dayDiff(e.testDay, p.dueOn)) <= 1));
    // The full diary text wins over what fits in the heading.
    if (exam) return { kind: "exam", eventId: exam.eventId, subject: exam.subject, testDay: exam.testDay, topic: (p.details?.trim() || topicOf(p.title)).slice(0, 2000) };
  }
  const near = (d: string | null) => p.dueOn === null || d === null || Math.abs(dayDiff(d, p.dueOn)) <= 1;
  const same = tasks.find(t => !t.planEventId && near(t.dueOn) && (subjectOf(t.subject ?? t.title) ?? subjectOf(t.title)) === subj && similarity(t.title, p.title) >= 0.5);
  if (same) return { kind: "duplicate", taskId: same.id, title: same.title };
  const twin = earlier.find(e => near(e.dueOn) && subjectOf(e.title) === subj && similarity(e.title, p.title) >= 0.6);
  if (twin) return { kind: "duplicate", taskId: "", title: twin.title };
  return { kind: "new" };
}

/** Diary lines that are appointments rather than homework (Wandertag, Elternabend …): suggested as "Termin". */
const EVENT_WORDS = /\b(wandertag|elternabend|elterngespräch|ausflug|exkursion|klassenfahrt|schulfest|sportfest|sporttag|projekttag|projektwoche|theater|konzert|fotograf|impfung|unterrichtsfrei|schulfrei|ferien|zeugnis|tag der offenen tür|museum|kino)\b/i;
export const looksLikeEvent = (p: Proposal) => !!p.isEvent || EVENT_WORDS.test(p.title);
