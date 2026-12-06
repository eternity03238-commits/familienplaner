/**
 * Lerncoach-Illustrationen (docs/learning-coach/ASSETS.md, 35 Originale unter public/learning-coach/).
 * Typed, fixed list: no file name is ever built from data. Alt text in German; purely decorative pictures get "".
 * 1200 × 900 = large pictures (heroes), 480 × 360 = card pictures. basePath-aware like lib/art/paths.ts.
 */
const BASE = process.env.NEXT_PUBLIC_ASSET_BASE ?? "";

export const COACH_ART = {
  "home-progress": { alt: "Goldener Stern mit Haken", large: true },
  homework: { alt: "Heft, Bleistift und Radiergummi", large: true },
  "test-prep": { alt: "Bücherstapel, Lernkarten und Lupe", large: true },
  "school-project": { alt: "Kleines Vulkanmodell", large: true },
  methods: { alt: "Gehirn aus Puzzleteilen", large: true },
  routines: { alt: "Kalender mit Sonnenaufgang", large: true },
  structure: { alt: "Verzweigte Bausteine", large: false },
  visualize: { alt: "Auge und Bilderrahmen", large: false },
  reduce: { alt: "Trichter, der Wichtiges herausfiltert", large: false },
  curiosity: { alt: "Funke und Glühbirne", large: false },
  connect: { alt: "Ineinandergreifende Kettenglieder", large: false },
  flashcards: { alt: "Karteikasten mit fünf Fächern", large: false },
  recall: { alt: "Gehirn mit Fragezeichen", large: false },
  "spaced-review": { alt: "Kalender mit Lernkarten", large: false },
  reading: { alt: "Offenes Buch mit Lupe", large: true },
  mindmap: { alt: "Verzweigte Gedankenkarte", large: true },
  cluster: { alt: "Gruppierte bunte Kugeln", large: false },
  "worked-example": { alt: "Rechenblöcke und Bleistift", large: false },
  "self-explanation": { alt: "Sprechblasen und Glühbirne", large: false },
  keyword: { alt: "Schlafendes Schaf auf einem Kissen", large: true },
  loci: { alt: "Aufgeschnittenes Haus mit vier Räumen", large: true },
  chain: { alt: "Verbundene Gegenstände", large: false },
  "body-list": { alt: "Figur mit Stationen rundherum", large: false },
  "learning-sheet": { alt: "Kleiner Zettel mit Notizen", large: false },
  proofread: { alt: "Bleistift und Pfeil zurück", large: false },
  focus: { alt: "Küchenwecker", large: true },
  pause: { alt: "Wasserglas und Pflanze", large: false },
  "project-plan": { alt: "Treppe mit Zielfahnen", large: true },
  competence: { alt: "Vier aufsteigende Stufen", large: true },
  help: { alt: "Zwei Hände halten eine Glühbirne", large: false },
  "parent-coach": { alt: "Zwei Sessel und ein gemeinsames Heft", large: true },
  "achievement-effort": { alt: "Pokal mit goldenem Stern", large: false },
  "achievement-prepared": { alt: "Blaues Kristallschild", large: false },
  "achievement-project": { alt: "Pokal mit Rakete", large: false },
  "learning-world": { alt: "Kleine Welt aus Büchern und Treppen", large: true },
} as const;

export type CoachArtId = keyof typeof COACH_ART;
export const isCoachArt = (id: string | null | undefined): id is CoachArtId => !!id && Object.prototype.hasOwnProperty.call(COACH_ART, id);
export const coachArtUrl = (id: CoachArtId) => `${BASE}/learning-coach/${id}.webp`;
/** Intrinsic size for width/height attributes (no layout shift). */
export const coachArtSize = (id: CoachArtId) => COACH_ART[id].large ? { width: 1200, height: 900 } : { width: 480, height: 360 };
