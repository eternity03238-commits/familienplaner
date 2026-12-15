/**
 * Textdetektiv (Lernweg B, five-step-reading): deterministic checks that work without AI.
 * - Is there enough material? (a passage of at least ~2 sentences / 60 characters)
 * - Does the chosen passage plausibly answer the child's question? (shared content words)
 * - Is the explanation from memory more than a copy of the passage? (low verbatim overlap)
 */
const STOP = new Set("der die das ein eine einer eines und oder aber auch nicht ist sind war waren wird werden hat haben in im an am auf aus bei mit von zu zum zur für über unter wie was wer wo warum wann man es sie er wir ihr ich du dass den dem des sich so als nur noch schon sehr".split(" "));
const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, " ").split(/\s+/).filter(w => w.length > 2 && !STOP.has(w));
const stem = (w: string) => w.replace(/(en|er|es|e|n|s)$/u, "");

export function materialStatus(passage: string | null | undefined): "missing" | "short" | "ok" {
  const t = (passage ?? "").trim();
  if (!t) return "missing";
  return t.length < 60 || words(t).length < 8 ? "short" : "ok";
}

/** 0–1: how many content words of the question appear in the passage (rough, stemmed). */
export function passageFit(question: string, passage: string): number {
  const q = [...new Set(words(question).map(stem))], p = new Set(words(passage).map(stem));
  if (!q.length) return 0;
  return q.filter(w => p.has(w)).length / q.length;
}

/** Share of the explanation's word sequences (3-grams) copied from the passage: high = copied, not explained. */
export function copiedShare(explanation: string, passage: string): number {
  const e = words(explanation), p = words(passage).join(" ");
  if (e.length < 3) return 0;
  let hits = 0, total = 0;
  for (let i = 0; i + 2 < e.length; i++) { total++; if (p.includes(`${e[i]} ${e[i + 1]} ${e[i + 2]}`)) hits++; }
  return total ? hits / total : 0;
}

/** Prepared help for the Textdetektiv, used when the AI is off or fails. */
export const READING_HINTS = [
  "Lies nur die erste und letzte Zeile des Abschnitts. Worum geht es?",
  "Welches Wort aus deiner Frage kommt im Text vor? Lies den Satz drumherum.",
  "Erkläre es, als würdest du es einem jüngeren Kind erzählen – ein Satz reicht.",
];
