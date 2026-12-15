"use client";
/** Lerncoach pictures in one place (lib/art/coach-art.ts): decorative next to their text, so alt="". */
import { learning } from "@familyos/planning";
import { coachArtSize, coachArtUrl, isCoachArt, type CoachArtId } from "../../lib/art/coach-art.ts";

export function Art({ id, size = "card", eager = false }: { id: CoachArtId | null; size?: "hero" | "card" | "thumb"; eager?: boolean }) {
  if (!id) return null;
  const { width, height } = coachArtSize(id);
  // eslint-disable-next-line @next/next/no-img-element -- static WebP from public/, also in the Pages export
  return <img className={`fo-coach-art fo-coach-art--${size}`} src={coachArtUrl(id)} alt="" width={width} height={height} loading={eager ? "eager" : "lazy"} decoding="async" />;
}

/** Picture for a method or special path (never built from task data). */
export function methodArt(method: string | null, special: string | null): CoachArtId | null {
  if (special === "fractions") return "worked-example";
  if (special === "moewenflug-flashcards") return "flashcards";
  if (special === "moewenflug-lighthouse") return "test-prep";
  const img = method ? (learning.METHODS as Record<string, { image: string } | undefined>)[method]?.image : null;
  return isCoachArt(img) ? img : null;
}

/** Picture for a task: routine, test, project or homework (Heute, Planer, Aufgabenblatt). */
export function taskArt(t: { title: string; subject?: string | null; details?: string | null; seriesId?: string | null }): CoachArtId {
  if (t.seriesId) return "routines";
  const type = learning.classify({ title: t.title, subject: t.subject ?? null, details: t.details ?? null });
  return type === "exam" || type === "vocabulary" || type === "dictation" || type === "formulas" ? "test-prep"
    : type === "project" || type === "presentation" ? "school-project" : "homework";
}

/** The five master skills (SPEC: Strukturieren, Visualisieren, Reduzieren, Spannung erzeugen, Verknüpfen). */
export const SKILLS: { id: learning.MasterSkill; title: string; text: string }[] = [
  { id: "structure", title: "Strukturieren", text: "Ordnung ins Thema bringen" },
  { id: "visualize", title: "Visualisieren", text: "Ein Bild im Kopf machen" },
  { id: "reduce", title: "Reduzieren", text: "Das Wichtigste herausfiltern" },
  { id: "curiosity", title: "Spannung erzeugen", text: "Mit eigenen Fragen neugierig werden" },
  { id: "connect", title: "Verknüpfen", text: "Neues mit Bekanntem verbinden" },
];

/** Pastel tone behind a picture (colour world from docs/learning-coach/ASSETS.md). */
const TONE: Record<string, "mango" | "sky" | "coral" | "mint" | "lavender"> = {
  "home-progress": "mango", homework: "mango", "test-prep": "sky", "school-project": "coral", methods: "mint", routines: "lavender",
  structure: "mango", visualize: "sky", reduce: "coral", curiosity: "mango", connect: "mint", flashcards: "mint", recall: "mint",
  "spaced-review": "sky", reading: "sky", mindmap: "mint", cluster: "coral", "worked-example": "mango", "self-explanation": "sky",
  keyword: "mango", loci: "mint", chain: "coral", "body-list": "sky", "learning-sheet": "mango", proofread: "coral", focus: "mint",
  pause: "mint", "project-plan": "coral", competence: "mango", help: "sky", "parent-coach": "mint", "achievement-effort": "mango",
  "achievement-prepared": "sky", "achievement-project": "coral", "learning-world": "mint",
};
export const artTone = (id: CoachArtId | null) => (id ? TONE[id] : undefined) ?? "mango";

/** A picture on its pastel field (the collage puts every illustration on a soft coloured card). */
export function ArtField({ id, size = "hero", eager = false }: { id: CoachArtId | null; size?: "hero" | "card"; eager?: boolean }) {
  if (!id) return null;
  return <div className="fo-lc-art" data-tone={artTone(id)} data-size={size}><Art id={id} size={size} eager={eager} /></div>;
}
