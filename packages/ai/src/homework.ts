/**
 * Photo of a homework diary → task proposals (ADR-0009). Pure: no IO, no model dependency.
 * The model only proposes; this module validates and normalises, the user confirms, the app saves via RPCs.
 */
import { z } from "zod";

export const MAX_IMAGE_BYTES = 3_500_000;
export const MAX_PROPOSALS = 15;

/** Request body of the route: one downscaled JPEG/PNG/WebP as data URL. */
export const HomeworkRequest = z.object({
  image: z.string().max(Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 40)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/, "image must be a base64 data URL")
});

/** What the model must return (tool input). Dates as YYYY-MM-DD or null. */
export const ModelOutput = z.object({
  tasks: z.array(z.object({
    title: z.string(),
    details: z.string().nullish(),
    is_event: z.boolean().nullish(),
    subject: z.string().nullish(),
    due_on: z.string().nullish()
  })).max(40),
  note: z.string().nullish()
});
export type ModelOutput = z.infer<typeof ModelOutput>;

export interface Proposal { title: string; dueOn: string | null; details?: string | null; isEvent?: boolean }

/** JSON schema of the tool the model has to call (kept in sync with ModelOutput by the test). */
export const TOOL = {
  name: "save_homework",
  description: "Gibt die Hausaufgaben zurück, die auf dem Foto stehen.",
  input_schema: {
    type: "object",
    properties: {
      tasks: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string", description: "Kurze Überschrift mit Fach, wie ein Kind es sagen würde, z. B. „Mathe: Buch S. 34 Nr. 2“ oder „Geo: Test lernen“ (höchstens etwa 80 Zeichen)." },
            details: { type: ["string", "null"], description: "Der vollständige Text dieses Eintrags aus dem Heft, Wort für Wort und ohne zu kürzen – z. B. alle Themen eines Tests. Null, wenn die Überschrift schon alles sagt." },
            is_event: { type: ["boolean", "null"], description: "true, wenn es ein Termin ist und keine Aufgabe (z. B. Wandertag, Elternabend, Ausflug, Schulfest, unterrichtsfrei)." },
            subject: { type: ["string", "null"], description: "Fach, falls erkennbar." },
            due_on: { type: ["string", "null"], description: "Fälligkeit als YYYY-MM-DD, falls erkennbar, sonst null." }
          },
          required: ["title", "due_on"]
        }
      },
      note: { type: ["string", "null"], description: "Nur falls das Foto unlesbar ist oder keine Hausaufgaben zeigt: ein kurzer Hinweis." }
    },
    required: ["tasks"]
  }
} as const;

/** Instructions for the model. Only the date context is passed besides the photo; no names, no family data. */
export function prompt(today: string, weekday: string): string {
  return [
    `Heute ist ${weekday}, der ${today} (Zeitzone Europe/Berlin). Das Foto zeigt eine Seite aus dem Hausaufgabenheft oder eine Tafel eines Kindes der 5. Klasse.`,
    "Lies die Hausaufgaben ab und gib jede Aufgabe einzeln zurück.",
    "Regeln: Erfinde nichts. Nur was auf dem Foto steht. Titel kurz, mit Fach vorne, wenn erkennbar (z. B. „Englisch: Vokabeln Unit 3 lernen“). Steht zu einem Eintrag mehr im Heft (z. B. alle Themen eines Tests), schreib den vollständigen Text Wort für Wort in details – nichts weglassen.",
    "Datum: Steht ein Wochentag oder Datum dabei, rechne es in YYYY-MM-DD um (der nächste passende Tag ab heute). „bis morgen“ = morgen. Sonst null.",
    "Ignoriere Namen, Unterschriften, Noten und Bemerkungen von Lehrkräften.",
    "Antworte ausschließlich über das Werkzeug save_homework."
  ].join("\n");
}

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Validates model output: trims, drops empties/duplicates, keeps dates only within yesterday … one year. */
export function normalise(raw: unknown, today: string): { proposals: Proposal[]; note: string | null } {
  const parsed = ModelOutput.safeParse(raw);
  if (!parsed.success) return { proposals: [], note: "Das Foto konnte nicht ausgewertet werden. Bitte noch einmal, etwas näher und gerade." };
  const seen = new Set<string>();
  const proposals: Proposal[] = [];
  for (const t of parsed.data.tasks) {
    const title = t.title.replace(/\s+/g, " ").trim().slice(0, 200);
    if (!title || seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    const d = t.due_on && /^\d{4}-\d{2}-\d{2}$/.test(t.due_on) && !Number.isNaN(Date.parse(`${t.due_on}T12:00:00Z`)) ? t.due_on : null;
    const dueOn = d && d >= addDays(today, -1) && d <= addDays(today, 365) ? d : null;
    // The full text from the diary (0026: up to 2000 characters), only when it says more than the heading.
    const raw = t.details?.replace(/\s+/g, " ").trim().slice(0, 2000) || null;
    const details = raw && raw.toLowerCase() !== title.toLowerCase() ? raw : null;
    proposals.push({ title, dueOn, details, ...(t.is_event ? { isEvent: true } : {}) });
    if (proposals.length >= MAX_PROPOSALS) break;
  }
  const note = parsed.data.note?.trim().slice(0, 200) || null;
  return { proposals, note: proposals.length ? null : note ?? "Auf dem Foto wurden keine Hausaufgaben gefunden." };
}
