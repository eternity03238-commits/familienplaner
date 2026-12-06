/** Pure text building for the evening overview (ADR-0010); no IO. */
/** Evening overview text: up to four lines, events first by time, then tasks. */
export function digestText(lines: { kind: string; line: string; sort_at: string }[]): { title: string; body: string } | null {
  if (!lines.length) return null;
  const order = { event: 0, task: 1, child_task: 2 } as Record<string, number>;
  const sorted = [...lines].sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || a.sort_at.localeCompare(b.sort_at));
  const shown = sorted.slice(0, 4).map(l => (l.kind === "event" ? "📅 " : "✅ ") + l.line);
  const more = sorted.length - shown.length;
  return { title: "Morgen bei euch", body: shown.join("\n") + (more > 0 ? `\n+ ${more} weitere` : "") };
}
