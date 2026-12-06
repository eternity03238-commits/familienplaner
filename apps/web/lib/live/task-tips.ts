/**
 * "So gehst du vor" for one task (pure, rule-based, no AI): short steps a 5th-grader can follow, built on the
 * learning methods in docs/learning/LERNMETHODEN.md (self-test cards, five-step reading, explain the solution path,
 * order your thoughts, first-step question). Picks the best match by title/subject/source.
 */
export interface TipTask { title: string; subject?: string | null; source?: string; kind?: string | null; seriesId?: string | null }
export interface Tips { method: string; steps: string[] }

const has = (t: TipTask, re: RegExp) => re.test(`${t.title} ${t.subject ?? ""}`);

export function tipsFor(t: TipTask): Tips {
  const title = t.title.toLowerCase();
  if (/stoff sammeln/.test(title)) return { method: "Gedanken ordnen", steps: [
    "Heft, Hefter und Buch für das Fach bereitlegen.", "Alle Themen seit der letzten Arbeit auf einen Zettel schreiben.",
    "Neben jedes Thema: kann ich ✓ · noch unsicher ~ · keine Ahnung ✗.", "Mit ~ und ✗ fängst du beim Üben an."] };
  if (/probetest/.test(title)) return { method: "Selbsttest wie in der Arbeit", steps: [
    "Such dir 4–6 Aufgaben wie in der Arbeit (Buch, Arbeitsblätter, alte Übungen).", "Timer auf 20 Minuten – ohne Hilfe lösen.",
    "Danach vergleichen. Jeder Fehler ist eine Lücke, die du jetzt noch schließen kannst.", "Lücken nochmal üben – dann bist du bereit. 💪"] };
  if (/üben/.test(title) && t.source === "learning_plan") return { method: "Über mehrere Tage wiederholen", steps: [
    "Nimm deine Themen mit ~ und ✗.", "Aufgaben erst selbst lösen, dann mit der Lösung vergleichen.",
    "Für Fakten: Karteikarten – vorne Frage, hinten Antwort. Aus dem Kopf antworten, dann umdrehen.", "Notiere, was noch hakt – das kommt beim nächsten Mal zuerst."] };
  if (has(t, /vokabel|englisch|französisch|latein|unit/i)) return { method: "Karteikarten mit Selbsttest", steps: [
    "Deutsche Seite lesen und das Wort aus dem Kopf sagen oder schreiben.", "Umdrehen und vergleichen. Richtig? Karte auf den ✓-Stapel.",
    "Falsche Karten kommen gleich nochmal dran.", "Morgen kurz die schweren Karten wiederholen – so bleibt es hängen."] };
  if (has(t, /lesen|text|lektüre|buch|lesetagebuch/i)) return { method: "In fünf Schritten lesen", steps: [
    "Überblick: Überschrift und Bilder anschauen.", "Eine Frage stellen: Was will ich herausfinden?", "Abschnitt für Abschnitt lesen.",
    "Nach jedem Abschnitt in einem Satz sagen, worum es ging.", "Am Text prüfen, ob deine Antwort stimmt."] };
  if (has(t, /mathe|rechn|s\.\s?\d|seite|nr\.?\s?\d|aufgabe\s?\d|bruch|geometrie/i)) return { method: "Lösungsweg erklären", steps: [
    "Aufgabe zweimal lesen und unterstreichen, was gefragt ist.", "Ein gelöstes Beispiel im Heft oder Buch anschauen: Warum klappt jeder Schritt?",
    "Jetzt deine Aufgabe genauso lösen.", "Ergebnis prüfen: Passt es? Hängst du fest, markier die Stelle und frag morgen nach."] };
  if (has(t, /ranzen|tasche/i)) return { method: "Checkliste", steps: [
    "Stundenplan für morgen anschauen.", "Bücher und Hefte nach Plan einpacken – Unnötiges raus.",
    "Federmappe, Trinkflasche, Sportzeug, Zettel zum Unterschreiben?", "Ranzen an die Tür stellen. Fertig!"] };
  if (has(t, /hausaufgabenheft|hausaufgaben eintragen/i)) return { method: "Kurz notieren", steps: [
    "Hausaufgabenheft aufschlagen.", "Für jedes Fach: Was ist bis wann zu tun?", "Mach ein Foto davon in familyOS – dann ist alles im Plan."] };
  if (has(t, /referat|vortrag|plakat|projekt/i)) return { method: "Gedanken ordnen", steps: [
    "Thema in die Mitte eines Blatts schreiben.", "Alles drumherum schreiben, was dir dazu einfällt.", "Ähnliches gruppieren.",
    "Wähle den nächsten kleinen Schritt – den planst du unter Projekte."] };
  return { method: "Erster Schritt", steps: [
    "Frag dich: Was ist mein erster Schritt? Woran merke ich, dass er geschafft ist?", "Alles bereitlegen, Handy weg.",
    "Timer stellen und loslegen – 15 bis 20 Minuten, dann kurze Pause.", "Am Ende prüfen: Ist alles fertig? Dann abhaken."] };
}
