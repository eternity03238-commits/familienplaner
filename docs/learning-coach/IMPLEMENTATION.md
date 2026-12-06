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
- **Lernwege auf dem Server (Migration 0030, lokal getestet, auf der gehosteten DB erst nach „einspielen“):**
  - Tabellen `learning_journeys` und `learning_reflections`, RLS erzwungen, ohne Tabellenrechte. Zugriff gibt es nur über drei Funktionen.
  - `save_learning_journey`: Nur das Kind schreibt, nur für eigene Aufgaben.
    - Idempotent und reihenfolgesicher: Ein älterer Stand wird ignoriert.
    - „Fertig“ bleibt fertig, die Hilfe-Bitte fällt nicht zurück.
    - Keine Freitexte.
  - `my_learning_journeys`: Das Kind liest seine eigenen Lernwege, inklusive Selbsteinschätzung.
  - `learning_overview`: Eltern lesen nur Aufgabe, Frist, Methode, Zustand, bestätigte und übersprungene Schritte, geprüfte Zahlen, Hilfe-Flag und Minuten. Die Selbsteinschätzung sehen sie nie.
  - Das Gerät bleibt führend (offline per localStorage). Der Abgleich läuft 1,5 s nach jeder Aktion, nach dem Neuladen und wenn das Gerät wieder online ist.
- **Elternansicht `/command/lernen`** (Kachel „Lernen“ auf der Startseite):
  - Je Kind eine Wochenbelastung: Lernzeit seit Montag, bestätigte Schritte, Fristen in 7 Tagen.
  - Darunter „Möchte Hilfe“ zuerst, dann „Läuft gerade“ nach Frist sortiert. Abgeschlossenes ist eingeklappt.
  - Keine Noten, keine Ranglisten, kein Vergleich zwischen den Kindern.

## Noch offen (nächste Schritte, je eigene Freigabe)

1. **0030 einspielen** (Freigabe „einspielen“). Danach in der Vorschau prüfen: Kind startet einen Lernweg, Elternansicht zeigt ihn. Noch offen: Lernweg auf einem zweiten Gerät fortsetzen (`my_learning_journeys` ist da, die App liest es noch nicht). Geplante Sessions erscheinen erst mit der Projektplanung.
2. **Projektplanung mit Etappen und Puffer** in der UI (`planProjectBackwards` ist fertig und getestet), Fokusansicht im Vollbild, Erfolge/Kompetenztreppe.
3. **Möwenflug:** Gegenstelle ist umgesetzt (Draft-PR eternity03238-commits/Englisch-_5thclass#1, Commit `298b4f9`, 18/18 Browsertests). Offen: iPhone-Prüfung, Merge nach Freigabe, dann Einschalten in familyOS.
4. **Assets und Collage** (unten) – visuelle Freigabe bleibt bis dahin offen.
5. Methoden mit Status `review` redaktionell freigeben (Loci, Kette, Körperliste).

## Assets und Designvorlage – Stand 6.12.2026

- **Quelle:** Die Collage und alle 35 WebP-Dateien kommen aus Branch `docs/learning-coach-v1` (Commit „add 35 original familyOS learning coach illustrations“). Sie wurden unverändert übernommen.
- **Geprüft:** Jede Datei wurde geöffnet. Motiv und Größe stimmen mit ASSETS.md überein: 17 Dateien in 1200 × 900, 18 in 480 × 360.
- **Zuordnung:** `apps/web/lib/art/coach-art.ts` ist eine feste, typisierte Liste mit deutschem Alttext und berücksichtigt den basePath. Kein Dateiname wird aus Daten gebaut.
- **Darstellung:** Die Bilder stehen neben ihrem Text und sind deshalb dekorativ (`alt=""`).
- **Eingebaut (Kind):**
  - Lernen-Start nach Ansicht 1 und 2 der Collage: `learning-world`, Kacheln mit `homework` und `methods`.
  - Aufgabenliste: je nach Aufgabe `homework`, `test-prep` oder `school-project`.
  - Methodenkoffer: das Bild der jeweiligen Methode.
  - Vorschlag und jeder Schritt: das Methodenbild. Sonderwege nutzen `worked-example` (Brüche), `reading`, `flashcards` und `test-prep` (Möwenflug).
  - Außerdem: `pause`, `help` (Hilfe-Bitte), `achievement-effort` (Geschafft) und `spaced-review` (Wiederholungsvorschlag).
- **Eingebaut (Eltern):** `/command/lernen` nutzt `parent-coach`.
- **Noch ohne Ansicht:** Für diese Bilder gibt es die Ansichten noch nicht: `home-progress`, `routines`, `structure`, `visualize`, `reduce`, `curiosity`, `connect`, `project-plan` (Projektplanung), `competence`, `achievement-prepared`, `achievement-project` (Erfolge/Kompetenztreppe) sowie `focus` als Vollbild-Fokusansicht. Als Methodenbild der Fokus-Zeit wird `focus` bereits gezeigt.
- **Gestaltung:** Blaue und gelbe Pinselakzente (oben links, unten rechts) auf den Coach-Karten, umgesetzt über die vorhandenen Papier-Tokens.
- **Screenshots** (`docs/learning-coach/screenshots/`):
  - Der echte Komponenten-Code wurde lokal mit Beispielaufgaben gerendert, bei 390 px, hell und dunkel.
  - Alle 26 sichtbaren Bilder laden.
  - Es gibt kein horizontales Scrollen.
  - Elternansicht in der Vorschau geprüft (Bild lädt, 1200 px).
- **Offen:**
  - Vergleich auf dem echten iPhone, Ansicht für Ansicht gegen die Collage, auf dem Gerät eines Kindes. Eltern sehen in `/explore` nur die Demo.
  - Ansichten 4 bis 10 der Collage brauchen eigene Bildschirme, die es noch nicht gibt: Schrittliste „Dein Lernweg heute“, Eselsbrücken-Eingabe, Gedächtnispalast mit Stationen, Mindmap-Ansicht, Methodenkoffer mit Fortschritt und Lernentwicklung/Kompetenztreppe.

## Tests (tatsächlich ausgeführt, siehe PR)

- `tests/learning-coach.test.ts` (9): Routing-Matrix 14+1, Determinismus, nur freigegebene Methoden, Sonderwege, Brüche, Lernweg-Zustand inkl. Neuladen/Pause, Wiederholungen, Projektplan, Möwenflug-Link (gültig/veraltet/manipuliert), Textdetektiv.
- `tests/learning-coach.test.ts` +1: Wochenbelastung (Wochenbeginn Montag, nur eigenes Kind, nur offene Fristen in 7 Tagen).
- `tests/db/quick-entry.test.ts` +1 (DB, lokal): Kind speichert, Eltern lesen nur den Umriss, Fremde sehen nichts, keine direkten Tabellenzugriffe, Prüfregeln, älterer Stand ignoriert, Fertig bleibt fertig, Lernweg verschwindet mit der Aufgabe. DB gesamt 85/85. Rollback und erneutes Anwenden lokal geprüft (36 → 34 → 36 Tabellen).
- `tests/ai-coach.test.ts` (4): Eingabeprüfung, alle drei Aktionen mit kontrolliertem Testanbieter, Rückfrage bei fehlender Info, ungültige Ausgabe/Fehler/Timeout → Rückfall, Datenminimierung und Prompt-Injection.
- Ein echter API-Aufruf ist nur ausgewiesen, wenn er in der Vorschau tatsächlich gelaufen ist (siehe PR-Text).

## Ergänzt am 6.12.2026 (Abend)

- **Lernziel und Selbstcheck vor dem Start (SPEC Schritt 2):**
  - Das Kind bestätigt das vorgeschlagene Ziel oder wählt ein anderes: Merken, Verstehen, Anwenden, Text schreiben, Projekt planen oder Korrigieren.
  - Die Methode passt sich dem Ziel an (`methodForGoal`, getestet). Methoden unter Prüfung oder in Erforschung kommen dabei nie in Frage.
  - Der Selbstcheck „Wie gut kennst du das schon?“ ist freiwillig und wird als `selfBefore` gespeichert. Er bleibt nur für das Kind sichtbar.
  - Der Schrittplan steht eingeklappt unter dem Start-Knopf.
- **Wochenstreifen auf Heute:**
  - Er zeigt heute und die nächsten sechs Tage.
  - Ein Punkt markiert Tage mit offenen Aufgaben.
  - Tippt das Kind auf einen Tag, sieht es die Aufgaben, die an diesem Tag fällig sind. „Zurück zu heute“ führt zurück.

## Barrierefreiheit und Offline – Prüfung 6.12.2026

- **axe-core 4 (WCAG 2.0 A/AA und 2.1 AA):**
  - Geprüft wurden 25 Lerncoach-Zustände, jeweils hell und dunkel, also 50 Seiten. Dazu gehören Vorschläge, alle Lernwege, Fokus, Pause, Geschafft, Lernen-Start, Heute, Schule, Projekte und Aufgabenblätter.
  - **0 Verstöße.**
  - Gegenprobe mit absichtlich fehlerhaftem Markup: axe meldet `image-alt`, `button-name` und `color-contrast`. Die Prüfung schlägt also tatsächlich an.
- **Tastatur:**
  - Geprüft in 7 Zuständen: Vorschlag, Schritt mit Hilfe, Eselsbrücke, Mindmap, Fokus, Lernen-Start und Gedächtnis-Route.
  - Jedes sichtbare Bedienelement ist per Tab erreichbar, jedes zeigt einen sichtbaren Fokusrahmen.
  - Elemente in eingeklappten Bereichen werden erst nach dem Öffnen erreichbar. So ist es gewollt.
- **VoiceOver am iPhone:** nicht geprüft. Das braucht ein echtes Gerät.
- **Offline:**
  - Lernstände liegen auf dem Gerät und überstehen Neuladen und Funkloch; sie werden nachgereicht, sobald wieder Netz da ist.
  - Ganz ohne Netz **startet die App nicht**. Der Service Worker (`public/sw.js`) ist laut ADR-0010 nur für Erinnerungen da und speichert nichts zwischen.
  - **Nachtrag:** Offline-Start ist für Kindergeräte umgesetzt (Freigabe 6.12.2026, siehe ADR-0010).

## Navigation der Kinder wie im Konzept (6.12.2026)

- Die Tabs heißen jetzt: Heute / Planer / Lernen / Erfolge / Familie.
- Die alten Adressen bleiben gültig. `/explore/schule` ist der Planer, `/explore/missionen` und `/explore/kalender` gehören zu Heute, `/explore/profil` zu Familie. Der Rücksprung aus Möwenflug ändert sich also nicht.
- `/explore/erfolge` zeigt Lernentwicklung, Erfolge, Sterne und Abzeichen. Die Lernen-Kachel „Mein Fortschritt“ führt dorthin.

## Produktion (6.12.2026)

- **Live:** seit PR #12, Adresse https://familienplaner-katschi.vercel.app. Vercel nennt zusätzlich `familienplaner-rho-nine.vercel.app`.
- **Umgebungsvariablen:** `GOOGLE_CLIENT_ID` und `GOOGLE_CLIENT_SECRET` gelten jetzt auch für die Produktion (eingestellt von Katharina). `SUPABASE_SECRET_KEY` ist dort über die Supabase-Integration gesetzt.
- **Neu-Build:** Dieser Commit löst den Neu-Build aus, damit die Produktion die Werte übernimmt. Ein „Redeploy“ in Vercel verlangt einen Authenticator-Code.
