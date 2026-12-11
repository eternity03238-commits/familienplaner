/**
 * Mitteilungen für Eltern (11.12.2026): was die Kinder geschickt haben – Wünsche, „Einlösen“ und die Stimmung
 * von heute/gestern. Rein, ohne IO. „Gesehen“ merkt sich das Gerät (Schlüssel pro Meldung); ändert ein Kind seine
 * Stimmung oder schreibt etwas dazu, ist das eine neue Meldung.
 */
export interface InboxGoal { id: string; child_person_id: string | null; title: string; status: string }
export interface InboxMood { day: string; mood: number; shared: boolean; went_well: string | null; do_better: string | null; thoughts: string | null }
export interface InboxItem {
  key: string; kind: "wish" | "redeem" | "mood"; child: string | null; who: string;
  title: string; body: string | null; mood?: number; low?: boolean; goalId?: string; href: string;
}

const MOOD_WORD: Record<number, string> = { 1: "schlecht", 2: "nicht so gut", 3: "geht so", 4: "gut", 5: "super" };

/** Short, stable fingerprint of the shared texts (no crypto needed; only "did it change?"). */
function fp(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

export function inboxItems({ goals, moods, names, today, yesterday }: {
  goals: InboxGoal[]; moods: Record<string, InboxMood[]>; names: Record<string, string>; today: string; yesterday: string;
}): InboxItem[] {
  const who = (id: string | null) => (id && names[id]) || "Ein Kind";
  const out: InboxItem[] = [];
  for (const g of goals) {
    if (g.status === "redeem_requested")
      out.push({ key: `redeem:${g.id}`, kind: "redeem", child: g.child_person_id, who: who(g.child_person_id), goalId: g.id,
        title: `${g.child_person_id ? who(g.child_person_id) : "Die Familie"} möchte „${g.title}“ einlösen`, body: "Das Ziel ist geschafft.", href: "/command/profil#g-belohnungen" });
    else if (g.status === "proposed")
      out.push({ key: `wish:${g.id}`, kind: "wish", child: g.child_person_id, who: who(g.child_person_id), goalId: g.id,
        title: `${who(g.child_person_id)} wünscht sich „${g.title}“`, body: "Lege fest, wie viele Sterne es braucht – oder lehne ab.", href: "/command/profil#g-belohnungen" });
  }
  for (const [child, list] of Object.entries(moods)) {
    const m = list.find(x => x.day === today) ?? list.find(x => x.day === yesterday);
    if (!m) continue;
    const texts = m.shared ? [m.went_well && `Gut lief: ${m.went_well}`, m.do_better && `Besser machen: ${m.do_better}`, m.thoughts && `Gedanken: ${m.thoughts}`].filter(Boolean) as string[] : [];
    out.push({ key: `mood:${child}:${m.day}:${m.mood}:${m.shared ? fp(texts.join("|")) : "-"}`, kind: "mood", child, who: who(child), mood: m.mood, low: m.mood <= 2,
      title: `${who(child)} fühlt sich ${m.day === today ? "heute" : "gestern"} ${MOOD_WORD[m.mood] ?? ""}`.trim(),
      body: texts.length ? texts.join(" · ") : m.shared ? null : "Nur das Gesicht geteilt, keine Worte.", href: "/command/stimmung" });
  }
  // Low moods and things waiting for a decision first.
  const rank = (i: InboxItem) => (i.kind === "mood" && i.low ? 0 : i.kind === "redeem" ? 1 : i.kind === "wish" ? 2 : 3);
  return out.sort((a, b) => rank(a) - rank(b));
}

export const SEEN_KEY = "familyos.inbox.seen.v1";
export function readSeen(raw: string | null): Set<string> {
  try { const a = JSON.parse(raw ?? "[]"); return new Set(Array.isArray(a) ? a.filter((x): x is string => typeof x === "string") : []); } catch { return new Set(); }
}
/** Newest last; keeps the store small. */
export function writeSeen(seen: Set<string>, add: string[]): string[] { return [...new Set([...seen, ...add])].slice(-200); }
