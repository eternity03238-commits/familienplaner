# Lerncoach – Umsetzungsstand und Entscheidungen (Branch `feature/learning-coach`)

Stand 2026-12-06. Basis: `sprint1/familie-onboarding` (aktiver Integrationsstand, Preview auf Vercel, Migrationen bis 0029).
Unterlagen: `SPEC.md`, `OPUS_5_5_HANDOFF.md`, `ASSETS.md`, `MOEWENFLUG_INTEGRATION.md` (aus `docs/learning-coach-v1` übernommen).

## Entscheidungen (gelten vor abweichenden Stellen in SPEC/Handoff)

| # | Entscheidung | Grund |
|---|---|---|
| E1 | Bestehende Aufgaben (`tasks`) bleiben führend; der Lernweg hängt an `taskId`. | Auftrag Abschnitt 3; kein zweites Aufgabenmodell. |
| E2 | Kern rein und deterministisch in `packages/planning/src/learning` (Methoden, Routing, Brüche, Lernweg, Wiederholung, Möwenflug-Vertrag, Textdetektiv). | Architekturtest: planning ohne IO/KI; gleiche Eingabe → gleicher Vorschlag. |
| E3 | Quellenstatus je Methode: `released` (empfehlbar), `review` (Loci, Kette, Körperliste – vollständig, aber redaktionell offen), `research-only` (Major-System, WissensPAARty usw. – keine Schritte, nie empfohlen). | SPEC: Spezialmethoden bis zur Freigabe deaktiviert, keine erfundenen Anleitungen. |
| E4 | Lernweg-Stand zuerst **lokal** (offline, Neuladen) im Gerät des Kindes; Server-Speicherung folgt mit eigener Migration. | Offline-Wiederaufnahme ohne neue Rechte; Migration braucht Freigabe. |
| E5 | Hilfe an Eltern nutzt den vorhandenen Bitten-Weg (`add_task_by_child` an einen Erwachsenen + Mitteilung). Eltern sehen nur „Hilfe bei: <Aufgabe>“ und einen konkreten Tipp – keine Antworten, keine Reflexion. | Bestehende Rechte und RLS bleiben unverändert. |
| E6 | Wiederholungen entstehen nur nach „Ja, eintragen“ als normale Aufgabe „Wiederholen: …“; Abstände 1/3/7/14 als Produktheuristik; nie am oder nach dem Testtag; Dedupe-Schlüssel Kind+Thema+Tag. | SPEC spaced-review; nichts heimlich planen. |
| E7 | KI: ein Endpunkt `POST /api/ai/coach` mit drei Aktionen (`understand`, `help`, `next`), Zod-geprüft in beide Richtungen, Berechtigung und Kontingent über das eigene Token (`use_ai_photo_quota`). Gesendet werden nur Aufgabentext/Ausschnitt/Versuch – als Daten in Tags. Ungültig/Fehler/Timeout → vorbereitete Hilfen. Rechenergebnisse prüft nur die Fachlogik. | Auftrag Abschnitt 4. |
| E8 | Navigation Kind: neuer Tab **Lernen** (`/explore/lernen`) statt „Kalender“; Kalender bleibt über das Datum auf „Heute“ erreichbar. | SPEC-Navigation; fünf Tabs passen auf 375 px. |
| E9 | Möwenflug-Aktion ist ausgeschaltet, bis Adresse und Gegenstelle geprüft sind (`NEXT_PUBLIC_MOEWENFLUG_URL`, `NEXT_PUBLIC_MOEWENFLUG_ENABLED=1`). Bis dahin üben Englisch-Vokabeln mit den Karteikarten des Lerncoachs. | Auftrag Abschnitt 6, MOEWENFLUG_INTEGRATION. |
| E10 | Bilder: Es werden **keine** Lerncoach-Illustrationen eingebunden, weil keine vorliegen (siehe unten). Keine erfundenen Pfade, keine Platzhalter. | ASSETS.md, Handoff Schritt 7. |

## Was umgesetzt ist

- **Methodenregister** (19 Einträge, Schritte mit Ziel/Handlung/Abschlusskriterium, Prüfkriterium, Bild-ID, Alternativen).
- **Routing** für 14 Aufgabentypen + unbekannt; Grund, Dauer, Alternativen, fehlende Angaben (eine Frage), Frist- und Zeitwarnungen; Routinen ohne Lernweg.
- **Lernweg A – Brüche:** Einstiegsfrage zur Stückgröße → Aufgabe (aus dem Aufgabentext, sonst reproduzierbar erzeugt) → ähnliche Aufgabe → Abschluss. Typischer Fehler „Zähler und Nenner addiert“ bekommt einen eigenen Hinweis; geprüfte Ergebnisse (x von y) getrennt von der Selbsteinschätzung.
- **Lernweg B – Textdetektiv:** Abschnitt eingeben/einfügen (oder auf Papier), Frage formulieren oder wählen, Stelle prüfen (passt die Stelle zur Frage?), aus dem Gedächtnis erklären (Text ausgeblendet, Kopie wird bemerkt), vergleichen. Fehlt Material, sagt der Coach das; KI-Hilfe nur auf den Ausschnitt gestützt.
- **Lernweg C – Englisch:** Vokabeln → Karteikarten in Möwenflug (Lektion nur per expliziter ID), Englisch-Test → Leuchtturm; Rückkehr über validierte Route; Aufgabe bleibt offen, bis das Kind sie selbst abhakt. Ausgeschaltet → Karteikarten im Lerncoach.
- **Alle freigegebenen Methoden** als Schrittkarten (eine Handlung pro Karte), Hilfeleiter (vorbereiteter Tipp → KI-Tipp → Bitte an Eltern), Zurück/Überspringen/Pause/Beenden, Fortsetzen nach Neuladen, „Schon erledigt“ jederzeit.
- **Einstiege:** „Mit Lerncoach starten“ im Aufgabenblatt (nur bei passenden Aufgaben), Tab „Lernen“ mit laufenden Lernwegen, Aufgaben und Methodenkoffer.
- **Eltern:** Hilfe-Bitten erscheinen wie bisher unter „Meine Aufgaben“, jetzt mit konkretem Tipp (z. B. „Lass dir die erste Minute des Referats erzählen“).

## Noch offen (nächste Schritte, je eigene Freigabe)

1. **Migration für Lernwege auf dem Server** (`learning_journeys` mit RLS: Kind schreibt eigene, Eltern lesen nur Fristen, bestätigte Schritte, geprüfte Zahlen, Hilfe-Flag; Reflexionen in eigener, nur fürs Kind lesbarer Tabelle). Danach Elternansicht „Wochenbelastung, geplante Sessions, bestätigte Schritte“.
2. **Projektplanung mit Etappen und Puffer** in der UI (`planProjectBackwards` ist fertig und getestet), Fokusansicht im Vollbild, Erfolge/Kompetenztreppe.
3. **Möwenflug-Gegenstelle** (`MOEWENFLUG_GEGENSTELLE.md`) im zweiten Repository, dann Geräteprüfung und Einschalten.
4. **Assets und Collage** (unten) – visuelle Freigabe bleibt bis dahin offen.
5. Methoden mit Status `review` redaktionell freigeben (Loci, Kette, Körperliste).

## Assets und Designvorlage – Prüfergebnis

- `docs/learning-coach/design/a_clean_infographic_app_concept_collage_in_a_brigh.png`: **fehlt** in allen Branches (`git ls-tree` über alle Remote-Branches) und in den Uploads dieser Sitzung.
- 35 WebP-Dateien `apps/web/public/learning-coach/*.webp`: **0 von 35 vorhanden.** Betroffen: alle Methodenkarten, Heute-Kacheln, Methodenkoffer, Fokus/Pause, Erfolge, Elterncoach, Lernwelt (Zuordnung siehe `OPUS_5_5_HANDOFF.md`).
- Die Bild-ID je Methode ist im Register hinterlegt (`image`), damit die Dateien ohne Codeänderung eingebunden werden können, sobald sie im Repo liegen.
- Die Zehn-Ansichten-Zuordnung zur Collage und der Screenshot-Vergleich sind erst mit der Originaldatei möglich.

## Tests (tatsächlich ausgeführt, siehe PR)

- `tests/learning-coach.test.ts` (9): Routing-Matrix 14+1, Determinismus, nur freigegebene Methoden, Sonderwege, Brüche, Lernweg-Zustand inkl. Neuladen/Pause, Wiederholungen, Projektplan, Möwenflug-Link (gültig/veraltet/manipuliert), Textdetektiv.
- `tests/ai-coach.test.ts` (4): Eingabeprüfung, alle drei Aktionen mit kontrolliertem Testanbieter, Rückfrage bei fehlender Info, ungültige Ausgabe/Fehler/Timeout → Rückfall, Datenminimierung und Prompt-Injection.
- Ein echter API-Aufruf ist nur ausgewiesen, wenn er in der Vorschau tatsächlich gelaufen ist (siehe PR-Text).
