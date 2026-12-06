# Opus 5.5 / Claude Code – Learning Coach
Lies zuerst SPEC.md im selben Verzeichnis. Dieses Paket ist freigegebene Produktabsicht, noch keine freigegebene Implementierung. Aktiven Integrationsbranch ermitteln (main ist Bootstrap), bestehende docs/lernmethoden und Design-Branches vergleichen, auf aktuellem Integrationsstand separaten Implementierungsbranch anlegen. Diese Spezifikation gezielt übernehmen; nicht blind ältere Branches mergen.

**Gesamtintegration:** Beginne mit der gemeinsamen familyOS-Aufgaben- und Lernwegstruktur. Teste sie mit Mathe und Sachtext. Integriere danach Englisch-Vokabeln und Englisch-Testvorbereitung gemäß [Möwenflug-Integration](MOEWENFLUG_INTEGRATION.md) in denselben Aufgabenfluss.

1. Inventar: bestehende Routen, Aufgabenmodelle, RLS, Planung, UI-Tokens, Assets, CLAUDE.md, Testbefehle dokumentieren. Konflikte mit vorhandenen Methoden auflösen; keine Funktionen entfernen.
2. Implementiere typisierte Methodenregistry mit Quellenstatus und deterministischer Zuordnung anhand Lernziel, nicht nur Fach. Tests für Matrix und unbekannte Fälle. Research-only niemals empfehlen.
3. Baue kinderfreundliche Heute-/Aufgabendetail-/Lernweg-Oberfläche mit Hauptaktion und direkter Alternative, Methodenkarten, Fortschritt, Hilfeleiter, Pausen/Resume. Bestehende Navigation erhalten, falls Anpassung nötig dokumentieren.
4. Implementiere Karteikarten mit Abruf, 5-Schritt-Lesen, Mindmap mit Listenalternative, Worked Example, Fokus und Projektplanung. Papierarbeit ermöglichen. Speichere Lernartefakte und Sessions mit bestehenden Berechtigungen.
5. Baue Wiederholungsvorschläge, Frist-/Kapazitätsprüfung, Freigabe und deduplizierte Jobs. Elternansicht mit aggregierten Daten und expliziter Hilfeanfrage. Keine privaten Reflexionen offenlegen.
6. Integriere Loci, Kettenmethode, Schlüsselwort, Körperliste, Lernzettel, Cluster und Korrekturassistent. Spezialmethoden nur nach redaktioneller Freigabe.
7. Assets: ASSETS.md ist verbindliches Briefing. Nur tatsächlich vorhandene Originaldateien verwenden; fehlende Bilder melden, keine erfundenen Pfade oder externen Hotlinks. Nutze die Originalillustrationen aus der Designübergabe und prüfe den Vollständigkeitsstatus vor der visuellen Freigabe.
8. Tests gemäß SPEC, responsive Screenshots für Kind/Eltern, Light/Dark, reduzierte Bewegung, Offline, RLS. Berichte echte Ergebnisse, Restlücken und Commit. Kein Produktionsdeploy ohne Freigabe.

## Designübergabe für Opus 5.5

Arbeite mit Claude Code auf dem in Schritt 1 ermittelten Integrationsstand. Die bestätigte Collage mit zehn Ansichten hat bei visuellen Konflikten Vorrang vor den Gestaltungsvorschlägen in SPEC.md. Die unveränderte [Originalcollage](design/a_clean_infographic_app_concept_collage_in_a_brigh.png) liegt mit der [Zuordnung der zehn Ansichten](design/README.md) im Repository. Für die visuelle Freigabe müssen die Collage und alle 35 Originalillustrationen im Übergabestand vorhanden sein. Die folgende Tabelle beschreibt die Einbauziele.

- Leite die Reihenfolge der zehn Ansichten aus der Collage ab. Halte pro Ansicht die entsprechende App-Route oder den UI-Zustand, die sichtbaren Komponenten und das Screenshot-Prüfziel fest. Prüfe jede Ansicht auf dem iPhone-Viewport gegen ihren Referenzausschnitt.
- Übernimm warmes cremefarbenes Papier, sichtbare blaue und gelbe Pinselakzente, dunkelblaue Typografie und die freundliche, plastische Bildsprache. Leite konkrete Farben, Typohierarchie, Abstände und Kartenformen aus der Vorlage ab. Prüfe Lesbarkeit und Kontraste über strukturiertem Hintergrund. Setze Text, Navigation und Aktionen als zugängliche UI um.
- Assets im vorhandenen Next.js-Projekt unter `apps/web/public/learning-coach/` einbinden. Verwende über eine typisierte Zuordnung die unten stehenden Dateinamen. Berücksichtige beim Erzeugen der URLs den bestehenden Basispfad für den GitHub-Pages-Build. Nutze leeren Alternativtext für rein dekorative Motive und klare deutsche Alternativtexte für informative Motive.
- Prüfe vor Freigabe alle 35 relativen Bildpfade im Quellbaum und im gebauten Webexport. Öffne jedes WebP, prüfe Motiv, Seitenverhältnis und Auflösung gegen ASSETS.md und vergleiche die zehn Implementierungs-Screenshots mit der Collage. Dokumentiere geprüfte Ansichten, Befehle, verbleibende Abweichungen und Commit-SHA.

| Assetdatei im Verzeichnis `learning-coach/` | Zuordnung in der App |
|---|---|
| `home-progress.webp` | Heute / Tagesfortschritt |
| `homework.webp` | Heute und Planer / Hausaufgaben |
| `test-prep.webp` | Heute und Planer / Testvorbereitung |
| `school-project.webp` | Heute und Planer / Schulprojekt |
| `methods.webp` | Lernen / Einstieg in die Methodenbibliothek |
| `routines.webp` | Planer / Lernroutinen |
| `structure.webp` | Methodenkoffer / Strukturieren |
| `visualize.webp` | Methodenkoffer / Visualisieren |
| `reduce.webp` | Methodenkoffer / Reduzieren |
| `curiosity.webp` | Methodenkoffer / Neugier wecken |
| `connect.webp` | Methodenkoffer / Verknüpfen |
| `flashcards.webp` | Methodenkarte und Lernschritt / Karteikarten |
| `recall.webp` | Methodenkarte und Lernschritt / Abruf |
| `spaced-review.webp` | Methodenkarte und Wiederholungsvorschlag / Verteiltes Üben |
| `reading.webp` | Methodenkarte `five-step-reading` |
| `mindmap.webp` | Methodenkarte und Lernschritt / Mindmap |
| `cluster.webp` | Methodenkarte und Lernschritt / Cluster |
| `worked-example.webp` | Methodenkarte und Lernschritt / Gelöstes Beispiel |
| `self-explanation.webp` | Methodenkarte und Lernschritt / Selbst-Erklärung |
| `keyword.webp` | Methodenkarte und Lernschritt / Schlüsselwort |
| `loci.webp` | Methodenkarte und Lernschritt / Loci |
| `chain.webp` | Methodenkarte und Lernschritt / Kettenmethode |
| `body-list.webp` | Methodenkarte und Lernschritt / Körperliste |
| `learning-sheet.webp` | Methodenkarte und Lernschritt / Lernzettel |
| `proofread.webp` | Methodenkarte `reverse-proofread` |
| `focus.webp` | Fokusansicht und Methode `focus-anchor` |
| `pause.webp` | Fokusansicht / Aktive Pause |
| `project-plan.webp` | Projektplanung / Meilensteine |
| `competence.webp` | Erfolge / Kompetenztreppe |
| `help.webp` | Lernweg / Hilfeleiter |
| `parent-coach.webp` | Command / Unterstützung und Elternhilfe |
| `achievement-effort.webp` | Erfolge / Einsatz |
| `achievement-prepared.webp` | Erfolge / Vorbereitung |
| `achievement-project.webp` | Erfolge / Projektabschluss |
| `learning-world.webp` | Lernen / Einstieg in die Lernwelt |

