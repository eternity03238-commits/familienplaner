/**
 * Link-Vertrag familyOS ↔ Möwenflug, Version 1 (docs/learning-coach/MOEWENFLUG_INTEGRATION.md).
 * Fragment: `#familyos-v1?mode=flashcards|lighthouse&lesson=<id>&return=<relative route>`.
 * - Only known lesson ids (stable PLANETS ids in Möwenflug index.html) are passed; anything else opens the selection.
 * - `return` is a relative familyOS route of a strict form; the absolute return address is built from a trusted,
 *   configured familyOS base – never from the fragment. Foreign hosts, protocols and `//` are rejected.
 * - No names, task texts, answers or grades are ever part of the link.
 * Pure: shared by the familyOS button and (as a reference) by the Möwenflug parser.
 */
export const CONTRACT = "familyos-v1";
export type MoewenMode = "flashcards" | "lighthouse";

/** Stable lesson ids in Möwenflug (PLANETS, checked in index.html @ e7e7680). */
export const MOEWEN_LESSONS: Record<string, string> = {
  haus: "Haus", u1: "Unit 1: At home with friends", ich: "Ich & Hobbys", fam: "Familie", sch: "Schulsachen",
  sea: "Strand & Brighton", far: "Farben, Zahlen & Tage", tie: "Tiere & Eigenschaften", ver: "Tun-Wörter & Co.",
  zim: "Mein Zimmer", hal: "Halloween",
};

/** Explicit mapping from words in a familyOS task to a Möwenflug lesson. Unknown → null (selection opens). */
const LESSON_MAP: [RegExp, string][] = [
  [/\bunit\s*1\b|at home with friends/i, "u1"], [/\bhalloween\b/i, "hal"], [/\b(bedroom|zimmer)\b/i, "zim"],
  [/\b(family|familie)\b/i, "fam"], [/\b(school things|schulsachen)\b/i, "sch"], [/\b(colou?rs?|numbers|days|farben|zahlen)\b/i, "far"],
  [/\b(animals|tiere)\b/i, "tie"], [/\b(hobbies|hobbys|steckbrief)\b/i, "ich"], [/\b(beach|brighton|strand)\b/i, "sea"],
];
export function lessonFor(text: string): string | null {
  for (const [re, id] of LESSON_MAP) if (re.test(text)) return id;
  return null;
}

/** Allowed return routes: the child's task overview or one task by an opaque id (UUID). */
const RETURN_RE = /^\/explore(\/(missionen|schule))?(\?aufgabe=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/;
export const isValidReturn = (r: string) => RETURN_RE.test(r);

export function buildMoewenLink(base: string, mode: MoewenMode, lesson: string | null, returnRoute: string): string | null {
  let url: URL;
  try { url = new URL(base); } catch { return null; }
  if (url.protocol !== "https:" || url.hash || url.search) return null;
  const params = new URLSearchParams({ mode });
  if (lesson && Object.hasOwn(MOEWEN_LESSONS, lesson)) params.set("lesson", lesson);
  params.set("return", isValidReturn(returnRoute) ? returnRoute : "/explore");
  return `${url.origin}${url.pathname}#${CONTRACT}?${params.toString()}`;
}

export interface ParsedFragment { mode: MoewenMode; lesson: string | null; returnRoute: string }
/** Strict parser (reference for Möwenflug): unknown keys, versions or values → null = normal app start. */
export function parseMoewenFragment(hash: string): ParsedFragment | null {
  const h = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!h.startsWith(`${CONTRACT}?`)) return null;
  const p = new URLSearchParams(h.slice(CONTRACT.length + 1));
  for (const k of p.keys()) if (!["mode", "lesson", "return"].includes(k)) return null;
  const mode = p.get("mode");
  if (mode !== "flashcards" && mode !== "lighthouse") return null;
  const lesson = p.get("lesson"), ret = p.get("return") ?? "/explore";
  return { mode, lesson: lesson && Object.hasOwn(MOEWEN_LESSONS, lesson) ? lesson : null, returnRoute: isValidReturn(ret) ? ret : "/explore" };
}

/** The absolute „Zurück zu meiner Aufgabe“ address: trusted familyOS base + validated relative route. */
export function returnUrl(trustedBase: string, route: string): string | null {
  let b: URL;
  try { b = new URL(trustedBase); } catch { return null; }
  if (b.protocol !== "https:") return null;
  return `${b.origin}${isValidReturn(route) ? route : "/explore"}`;
}
