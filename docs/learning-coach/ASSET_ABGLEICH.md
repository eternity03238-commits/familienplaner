# Abgleich der 35 Lerncoach-Motive (Stand 6.12.2026)

**Prüfweg:**
- Der echte Komponenten-Code (`LearningCoach.tsx`, `LiveExplore.tsx`, `KidTasks.tsx`) wurde lokal mit synthetischen Aufgaben und Lernwegen gerendert. Dabei wurden die PIN-Sperre und die Datenquellen ersetzt.
- Danach wurden Screenshots in Chromium gemacht: 390 px hell, ausgewählte Zustände zusätzlich dunkel und 320 px.
- Die Bilder liegen in `screenshots/v2/`. Kein Bild fehlte, und nirgends gab es waagerechtes Scrollen.
- Die Elternansicht wurde in der Vercel-Vorschau geprüft.
- **Kein echtes iPhone.** Kinderansichten zeigen Eltern nur eine Demo.

**Zählweise:** „Am Ort“ heißt, dass das Bild im vorgesehenen App-Zustand sichtbar ist. Eine Liste allein zählt nicht.

| Motiv | Vorgesehener Ort (Handoff) | Erreichbar über | Status |
|---|---|---|---|
| home-progress | Heute / Tagesfortschritt | Heute › „Heute zu tun“ (Fortschrittszeile); Lerncoach „Aufgabe erledigt“ | am Ort |
| homework | Heute und Planer / Hausaufgaben | Aufgabenblatt einer Hausaufgabe; Lernen › Kachel „Meine Aufgaben“ und Aufgabenliste | am Ort |
| test-prep | Heute und Planer / Testvorbereitung | Aufgabenblatt eines Tests oder Vokabeltests; Leuchtturm-Einstieg | am Ort |
| school-project | Heute und Planer / Schulprojekt | Projekte (`/explore/projekt`), Projektliste; Mindmap-Start bei Projektaufgaben | am Ort |
| methods | Lernen / Methodenbibliothek | Lernen › Kachel „Lernmethoden“ | am Ort |
| routines | Planer / Lernroutinen | Aufgabenblatt einer täglichen Aufgabe (z. B. Englisch lernen) | am Ort |
| structure, visualize, reduce, curiosity, connect | Methodenkoffer / fünf Fähigkeiten | Lernen › Methodenkoffer, je Fähigkeit eine Gruppe | am Ort (5) |
| flashcards, recall, spaced-review, mindmap, cluster, worked-example, self-explanation, learning-sheet | Methodenkarte und Lernschritt | Methodenkoffer und an jedem Schritt der Methode; `spaced-review` zusätzlich im Wiederholungsvorschlag | am Ort (8) |
| reading | Textdetektiv | Vorschlag und Schritte des Textdetektivs | am Ort |
| keyword | Eselsbrücke | Großes Bild im Schritt „Bild“ der Eselsbrücke, mit eigenem Wortpaar und Merkhilfe | am Ort |
| proofread | Rückwärts korrigieren | Methodenkoffer und Schritte | am Ort |
| focus | Fokusansicht, Fokus-Zeit | Lernen › Kachel „Fokus“ (Vollbild mit Uhr); „Fokus“ in jedem Lernweg; Schritt „Fokus“ der Fokus-Zeit | am Ort |
| pause | Fokus / Aktive Pause | Aktive Pause im Fokus; Pause im Lernweg | am Ort |
| project-plan | Projektetappen | Projekte (Kopfbild); Lernweg Projektplan (Schritt „Ergebnis“) mit Weg zum Projektplaner | am Ort |
| competence | Lernentwicklung | Lernen › „Mein Fortschritt“: Kompetenztreppe aus echten Lernwegen | am Ort |
| help | Hilfeleiter | In jedem Lernschritt: „Hängst du fest?“, Tipp, dann Bitte an die Eltern | am Ort |
| parent-coach | Command / Elternunterstützung | `/command/lernen` (in der Vorschau geprüft) | am Ort |
| achievement-effort, achievement-prepared, achievement-project | Erfolge | Lernen › „Mein Fortschritt“ › Erfolge (aus echten Meilensteinen); Einsatz-Pokal zusätzlich bei „Geschafft!“ | am Ort (3) |
| learning-world | Lernen / Einstieg | Lernen › Kopfbild | am Ort |
| loci, chain, body-list | Methodenkarte und Lernschritt (Gedächtnispalast, Kette, Körperliste) | Werkzeug mit Stationen ist fertig und gerendert geprüft (`loci-weg`, `loci-abruf`, `kette`, `koerperliste`). Für Kinder sichtbar erst nach der redaktionellen Freigabe. | am Ort (3), freigegeben 6.12.2026 |

**Ergebnis: 35 von 35 Motiven sind an ihrem vorgesehenen Ort sichtbar.** Gedächtnis-Route, Kettenmethode und Körperliste hat Katharina am 6.12.2026 redaktionell freigegeben.

**Wartet auf Freigabe – `loci`, `chain`, `body-list`:**
- Das Werkzeug ist fertig (Stand 6.12., Nachmittag): Stationen anlegen, Begriffe zuordnen, Geschichte oder Bilder, dann der Reihe nach abrufen und das Ergebnis prüfen.
- Kinder können die drei Methoden erst starten, wenn ihr Status in `packages/planning/src/learning/methods.ts` von `review` auf `released` wechselt. Das ist die redaktionelle Freigabe.

## Zehn Ansichten der Collage

| Ansicht | Umsetzung | Abweichung |
|---|---|---|
| 1 familyOS Lerncoach | Lernen-Kopf mit `learning-world` | Kein eigener Startbildschirm; die Lernen-Seite ist der Einstieg. |
| 2 Dein Lerncoach | Sechs Kacheln wie in der Collage. „Motivation“ führt zu Sternen und Wünschen auf Heute, „Familie“ zum Profil. | Für Motivation und Familie gibt es kein Originalbild; dort stehen ein Symbol und eine Pastellfläche. |
| 3 Englisch | Vorschlag „In Möwenflug üben“ mit `flashcards`, Strategie und Start; Möwenflug ist eingeschaltet | Möwenflug ist eingeschaltet (6.12.2026), aber noch nicht auf einem iPhone geprüft. |
| 4 Dein Lernweg heute | Schrittplan im Vorschlag mit Minuten je Schritt; während des Lernens „Alle Schritte“ mit Haken (eingeklappt) | — |
| 5 Deine Eselsbrücke | Wortpaar groß, `keyword`, Feld „Meine Merkhilfe“ | — |
| 6 Dein Gedächtnispalast | Haus-Bild, vier nummerierte Orte mit Begriffen, Abruf Station für Station | — |
| 7 Dein Textdetektiv | Fünf Schritte mit Fortschritt und `reading` | — |
| 8 Mindmap | Mitte mit vier farbigen Ästen, Stichwörtern und gestrichelten Verbindungslinien | — |
| 9 Dein Methodenkoffer | Gruppen nach Fähigkeit, Stufe und „×-mal geschafft“ je Methode | Keine Prozentbalken, weil die SPEC Prozente ohne Nenner verbietet. |
| 10 Deine Lernentwicklung | Vier Stufen, aktuelle umrandet, darunter Erfolge | Stufe 4 heißt „Sicher anwenden“ (SPEC) statt „Beherrschen“ (Collage). |

## Ebenfalls umgesetzt (6.12., Nachmittag)

- **Anderes Gerät:** Gibt es auf dem Gerät keinen Lernweg, holt die App den Stand vom Server (`my_learning_journeys`). Sie macht pausiert beim nächsten offenen Schritt weiter. Ist der Lernweg fertig oder hat sich die Methode geändert, beginnt sie neu.
- **Eltern** (`/command/lernen`): je Kind „Geplant in den nächsten 7 Tagen“. Das sind Lernplan-Schritte, Projektetappen und angenommene Wiederholungen.
- **Tests:** 182 Unit-Tests, darunter das Wiederherstellen vom Server und die geplanten Lernzeiten.
