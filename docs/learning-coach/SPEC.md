# familyOS Learning Coach – verbindliche Produktspezifikation v1
Stand 2026-12-06. Ziel: Plan → Learn → Grow. Ergänzt bestehende Schulaufgaben, keine Abhol- oder Transportfunktion. Basis: Vortrags-Handout „Das Lernen lernen – Live-Tour 2026“, Akademie für Lernpädagogik, S. 6,12,18,20–33. Handout nicht im öffentlichen Repository veröffentlichen. Die folgenden Workflows sind eigene familyOS-Entwürfe, keine behaupteten Originalanleitungen.

## Produktprinzipien
Kinder lernen an realen Aufgaben, nicht in einem losgelösten Kurs. Empfehlungen freiwillig, erklärbar, überspringbar; direkter Erledigen-Weg bleibt. Alter, Lernziel, Vorwissen, Frist, freie Zeit, bisherige Ergebnisse und Wunsch des Kindes beeinflussen Vorschlag; keine starren Lerntypen. Kein Ranking, Streak-Verlust, Zeitdruck, Diagnose oder Notenprognose. Eltern unterstützen, statt zu überwachen. Offline-fähige PWA, iPhone-first. Bestehende Explore/Command-Rollen und Berechtigungen erhalten.

## Pädagogisches Modell
Fünf Masterfähigkeiten laut Handout S.12/18: Strukturieren (Netzwerk), Visualisieren (Bild), Reduzieren (Filter), Spannung erzeugen (Funke), Verknüpfen (Kette). Vier Dimensionen: Lerntechnik, Konzentration, Motivation, Selbstorganisation. Kompetenztreppe inspiriert S.21–26, kindgerechte Begriffe Entdecken/Verstehen/Üben/Sicher anwenden. Kein linearer Zwang; je Thema und Methode separat; nur konkrete Beobachtungen, selbstständige Anwendung und verzögerter Abruf gelten als Evidenz; keine Prozentwerte ohne nachvollziehbaren Nenner.
S.20 Alter × 2 Minuten nur optionaler heuristischer Startwert, nicht wissenschaftliche Konzentrationsgrenze; Kind wählt kürzer/länger, jederzeit Pause. S.28–33 positive Sprache, Fehler als Helfer, störungsfreie Lernumgebung, Pausen, rückwärts korrigieren. Keine verpflichtende 30-Minuten-Handyregel. 
Externe wissenschaftliche Ausgangspunkte für Redaktion: Dunlosky et al. 2013 doi:10.1177/1529100612453266 (Übungstests und verteiltes Üben); Cepeda et al. 2006 doi:10.1037/0033-2909.132.3.354 (Spacing); EEF Metacognition and Self-Regulated Learning guidance (https://educationendowmentfoundation.org.uk/education-evidence/guidance-reports/metacognition). Quellen vor Freigabe prüfen, keine Gleichsetzung aller Methoden mit gleich starker Evidenz.

## Design
Ivory #F6F1E7, Ink #243B50, Mango #FFC34D Hausaufgaben, Ocean #398BDB Tests, Coral #F17C69 Projekte, Mint #8AD4B3 Methoden, Lavender #B9B8EB Routinen. Dunkelmodus tiefes Blaugrün #152E39; semantische Kontrasttokens statt ungeprüfter weißer Schrift auf Pastell. Plus Jakarta Sans Überschriften, Inter Text, lokale Fonts nur mit Lizenz; Systemfallback. 8pt Raster, 16–24px Radien, Mindesttouchziel 44px, Safe Areas, Dynamic Type/Zoom, Tastatur, Screenreader, WCAG AA prüfen. Haptisch wirkende kurze Animationen, prefers-reduced-motion respektieren. Illustrationen dekorativ/alt je Bedeutung; nie ganze interaktive Oberfläche als Bild. Keine dominante lila Fläche, keine Standard-Emoji-Grafik, kein überladenes Spiel. Hochwertige matte 3D-Objekte, weiche Schatten, warmes Licht, farbige Hintergründe; pro Ansicht ein Hero, kleine Icons für Listen. Siehe Assetmanifest, keine externen Hotlinks.
Navigation Kind: Heute / Planer / Lernen / Erfolge / Familie (bestehende Routen abgleichen); Eltern Command: Wochenbelastung, Fristen, Unterstützungswünsche, geplante Sessions. Heute: Wochenstreifen, Tagesfortschritt 2/4, nächste Aufgabe, Dauer, Fälligkeit, fachlicher Fortschritt getrennt. Aufgabenkarte hat Hauptaktion Lernen/Weiter und alternative direkte Bearbeitung. Lernseite: Methodenbibliothek, laufende Lernwege, Wiederholungen, Methodenkoffer. Fokus: Vollbild, Thema, Timer, Pause/Weiter/Ende, kein Autoplay-Sound. Erfolge: sammelbare Objekte für echte Meilensteine, keine Strafen.
## Nutzerfluss
1. Aufgabe erfassen/importieren: Fach, Titel, Beschreibung, Typ, Frist, Teilziele, Materialreferenzen, geschätzte Zeit; fehlende Angaben mit einer gezielten Frage oder bearbeitbarem Vorschlag.
2. Lernziel auswählen/bestätigen: erinnern, verstehen, anwenden, Text produzieren, Projekt planen, korrigieren. Selbstcheck (neu/etwas bekannt/sicher); nicht mit verifiziertem Wissen verwechseln.
3. Empfehlung: eine Hauptmethode + optional eine ergänzende Methode, Grund in einem Satz, geschätzte Dauer, Alternativen und direkt bearbeiten. Keine Lernpflicht bei kurzer Routineaufgabe.
4. Lernweg: kleine versionierte Schritte, jeweils Ziel, konkrete Aktion, optionales Werkzeug und Abschlusskriterium. Fortschritt speichern, zurück/überspringen/pausieren, Papierarbeit unterstützen.
5. Hilfeleiter: kleiner Hinweis → Teilaufgabe → ähnliches Beispiel → andere Methode → Pause → explizite Elternhilfe. Keine fertige Hausaufgabenlösung. Kind entscheidet.
6. Ergebnischeck: Abruf ohne Vorlage, Antwort vergleichen, Rückmeldung und Korrektur; Selbstcheck separat; Fehler erneut üben.
7. Abschluss: Aufgabe erledigt oder teilweise; kurzer freiwilliger Methodenfeedback (hilfreich/nicht hilfreich); offene Themen, Vorschläge für nächste Wiederholung; Termin erst nach Freigabe gemäß bestehender Planung. Nichts heimlich verschieben.
8. Wiederaufnahme: gespeicherter Schritt, Materialien, Timer ohne Zeitverlust (wall-clock Zeitstempel; Pause explizit), Offline-Konflikte sicher behandeln.

## Routingmatrix
- Vokabeln: Schlüsselwort für schwierige Wörter, Karteikarten mit aktivem Abruf, verteilte Wiederholung.
- Gedicht/Reihenfolge: Kettenmethode oder Loci, abschnittsweise freier Abruf und Probe.
- Sachtext: 5-Schritt-Lesen, Selbst-Erklärung, Abruf.
- Diktat: kurze verteilte Übung, rückwärts Wort für Wort korrigieren; Inhalt separat prüfen.
- Mathematik: gelöstes Beispiel verstehen, Erklärung, ähnliche Aufgabe selbst lösen, Fehleranalyse; kein reines Auswendiglernen.
- Formeln: Karteikarten, Skizze, Anwendung; Bedingungen und Einheiten.
- Geschichte: Zeitstrahl, Loci bei Reihenfolgen, Ursachen erklären, Abruf.
- Biologie: Skizze/Mindmap + Abruf, Loci für Sequenzen.
- Referat: Brainstorming, Mindmap, Quellen, Gliederung, Reduzieren, Probevortrag.
- Aufsatz: Clustermap, Gliederung, schreiben, Inhalt/Struktur und Rechtschreibung getrennt überarbeiten.
- Klassenarbeit: Themencheck, kurze Einheiten, Selbsttests und Wiederholung; Frist und freie Zeit berücksichtigen.
- Projekt: rückwärts von Frist planen, Meilensteine, Zeitpuffer, Teilaufgaben, Fortschritt nach erledigten Schritten.
- Startschwierigkeiten: kleiner erster Schritt, optionales Ritual, kurze Fokuszeit.
- Konzentrationsschwierigkeit: Umgebung prüfen, Pause, kürzere Blöcke; nicht diagnostizieren.

## Ausführbare Methoden-Templates
Je Methode: id, Titel, Zieltypen, Alters-/Komplexitätsanpassung, Material, Voraussetzungen, Schritte, geschätzte Dauer, Prüfkriterium, Quellenstatus, Bild-ID, Alternativen. 
- recall: Material kurz ansehen → weglegen → Frage aus Erinnerung beantworten → Vorlage prüfen → Fehler verbessern → später erneut versuchen.
- spaced-review: Fragen/Karten mit Lernziel verbinden → Selbsttest → richtig/unsicher/falsch → nächsten Termin vorschlagen; Startabstände 1/3/7 Tage als Produktheuristik, bei Fehler kürzer, bei Sicherheit länger; keine Termine nach Prüfung außer freiwilliger Langzeitwiederholung.
- flashcards: Kind formuliert klare Frage und knappe Antwort → verdeckter Abruf → aufdecken → vergleichen → Wiederholung einplanen; beide Sprachrichtungen optional.
- five-step-reading: Überblick (Titel/Bilder) → zwei Fragen → gezielt lesen → ohne Vorlage zusammenfassen → Fragen beantworten/überprüfen. Eigene SQ3R-nahe Umsetzung.
- mindmap: Thema in Mitte → Hauptäste → Stichwörter → Verbindungen → ohne Vorlage erklären. Tastatur-/Listenalternative.
- cluster: freie Assoziationen → Gruppen bilden → relevante Ideen auswählen → Gliederung.
- worked-example: Beispiel lesen → jeden Schritt erklären → Hilfe reduzieren → ähnliche Aufgabe lösen → vergleichen. Bei Bedarf Voraussetzung wiederholen.
- self-explanation: in eigenen Worten erklären → Warum/Wie-Fragen → Lücken markieren → nachschlagen → erneut erklären.
- keyword: Wort hören/lesen → ähnlich klingende Merkhilfe finden → Bild mit Bedeutung verknüpfen → ohne Hinweis abrufen; optional, wenn geeignet.
- loci: vertraute Route wählen → feste Stationen ordnen → je Station ein lebhaftes Merkbild → mental ablaufen → ohne Vorlage abrufen. Keine realen Wohnungsfotos/Adressen nötig.
- chain: Begriffe ordnen → ungewöhnliche Geschichte aus aufeinanderfolgenden Bildern erstellen → ohne Vorlage in Reihenfolge erinnern.
- body-list: neutrale Körperstationen (Kopf, Schulter, Hand etc.) in feste Reihenfolge bringen → Begriffe verknüpfen → abrufen; Alternative Route anbieten.
- learning-sheet: zentrale Ideen auswählen → in eigenen Worten auf kleinen Lernzettel → verdecken → rekonstruieren; kein unerlaubter Prüfungs-Spickzettel.
- reverse-proofread: Text inhaltlich normal lesen → Wörter rückwärts einzeln auf Schreibweise prüfen → korrigieren → Satzzeichen separat prüfen.
- focus-anchor: Arbeitsplatz vorbereiten → Ziel formulieren → freiwilliges Startsignal → kurze Fokuszeit → Pause → reflektieren.
- project-plan: Ergebnis definieren → Schritte rückwärts planen → Termine/Puffer vorschlagen → freigeben → Fortschritt aktualisieren.
- reflection: Was hat geholfen? Was fehlt noch? Was ist mein nächster Schritt? freiwillig, privat.
- major-system: Zahlen-zu-Laut-System nur nach Quellenprüfung und sprachspezifischer Redaktion.
- research-only: WissensPAARty, Treppenlernen, cleveres Quadrat, Bogenschützenmethode, High-Five, The Game, Speedreading, spezifische Mnemo-/Notizvarianten: Handout nennt sie, erklärt sie nicht vollständig. Originaldefinition, Evidenz, Rechte prüfen; keine erfundene Anleitung, nicht aktiv empfehlen.

## Beispielreisen (synthetische Daten)
A Englisch 20 Vokabeln bis Freitag: 3 min kennenlernen, 5 min Merkhilfen für schwierige Wörter, 7 min verdeckter Abruf, 3 min Fehlerkorrektur; Folgeeinheiten nach Leistung/Frist. 
B Bio Verdauung: vertraute Route Flur/Mund, Küche/Speiseröhre, Wohnzimmer/Magen, weitere Stationen Dünndarm/Dickdarm nach Unterrichtsmaterial; mentale Bilder, ohne Vorlage Reihenfolge und Funktion erklären. 
C Sachtext: Textdetektiv zeigt immer genau einen Schritt, Frage-/Notizfelder optional, papierbasierter Abschluss möglich.
D Referat Vulkane 7 Tage: Thema eingrenzen, recherchieren, Mindmap, Folien/Stichworte, frei sprechen, Probe mit Puffer. Quellen aus Schulmaterial, keine erfundenen Quellen. 
E Mathe Bruchrechnung: Beispiel erklären, eine ähnliche Aufgabe ohne Hilfe, Fehler prüfen, erneute Anwendung an anderem Tag.
## Eltern
Nur berechtigte Haushaltsmitglieder, bestehende RLS. Zeige Fristen, vorgeschlagene Lernzeiten, bestätigte Schritte, objektiv verifizierte Abrufzahlen (z.B. 16/20), explizite Hilfeanfragen. Keine privaten Reflexionen, Audio, Rohantworten oder impliziten Diagnosen. Hinweise: „Lass dir den Rechenweg erklären“ statt „kontrolliere alles“. Keine Kindervergleiche.
## Architektur (Vorschläge, an vorhandene Verträge anpassen)
packages/domain: versioniertes LearningMethod, LearningGoal, LearningJourney, LearningStep, Attempt, ReviewProposal, LearningArtifact, SupportRequest; IDs householdId/childId/taskId, provenance, timestamps, state, visibility. Existing task bleibt führend. packages/planning: pure deterministische classify/recommend/build/schedule-Funktionen; Ergebnis enthält Grund und fehlende Daten, keine KI nötig. apps/web: Explore-Lernwege, Tools, Methodenkoffer, Command-Zusammenfassung, Featureflag. packages/database: additive Migrationen, FK/constraints, RLS deny by default, serverseitige Autorisierung; workers/jobs: idempotente Wiederholungsjobs und Dedupe-Key child+topic+due; packages/ai: optional und explizit freigegeben, minimierte Daten, strukturierte validierte Vorschläge, keine direkten DB-Schreibrechte. Keine echten Kinderdaten im öffentlichen Repo. Export/Löschung, Aufbewahrung, Einwilligung und Rechte vor Produktivbetrieb prüfen. 
State machine: proposed → accepted → in_progress ↔ paused → completed; cancelled separat. Step: pending/active/done/skipped; Skip zählt nicht als Können. Review: proposed/accepted/due/done/declined. Artifact privat standardmäßig, Freigabe explizit. Timer und Sync niemals Leistungsnachweis.
## Akzeptanztests
Routing für 14 Aufgabentypen inkl. unbekanntem Typ; gleicher Input ergibt gleichen Vorschlag; keine Fristüberschreitung ohne Warnung; Ablehnen erzeugt keinen Termin; doppelte Jobs erzeugen keine Duplikate; Pause/Reload/Offline ohne Datenverlust; Wechsel zwischen Kindern ohne Datenleck; RLS gegen fremde Haushalte und private Reflexionen; Tests mit synthetischen Daten. Tastatur, VoiceOver, 320px/iPhone, Dark Mode, reduced motion; Farbcodierung zusätzlich Text/Icon. Kein blockierter direkter Aufgabenabschluss. Selbsttest-Ergebnisse von Selbsteinschätzung unterscheiden. Assetpfade tatsächlich vorhanden und Build erfolgreich. npm test, typecheck, lint, build, security:bundle, smoke:web gemäß vorhandenen Scripts; CI-Logs berichten, keine behaupteten Tests.
## Implementierungsreihenfolge
0. Aktuellen aktiven Integrationsbranch bestimmen, diff zu docs/lernmethoden, vorhandene CLAUDE.md lesen, keine Regression. 1. Methodenregister + Quellenstatus + Routingtests. 2. Designsystem und Assets, responsive Explore/Command. 3. Lernweg-State und persistente Sessions. 4. Karteikarten, Textdetektiv, Mindmap, Fokus. 5. Wiederholungen/Elterncoach/RLS. 6. Loci, Ketten, weitere Tools. 7. Usability mit altersgerechten synthetischen Szenarien; reale Pilotdaten erst nach Datenschutzfreigabe. Spezialmethoden bleiben gesperrt bis redaktioneller Freigabe.
