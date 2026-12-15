# ADR-0012: Automatischer Lernplan je Klassenarbeit

Status: angenommen (Sprint 1) · Migration `0014_learning_plans.sql`

## Kontext
Aus beste.schule kommen Klassenarbeiten als ganztägige Familientermine (ADR-0011). Kinder in Klasse 5 fangen erfahrungsgemäß zu spät an zu lernen und sehen nicht, wie weit sie sind. Außerdem zeigte der erste echte Import zwei Fehler: Hausaufgaben erschienen doppelt (Doppelstunden: gleicher Text, zwei Eintrags-IDs) und eine Woche zu spät (Annahme „fällig zur nächsten Stunde“ war falsch – die Schule trägt Hausaufgaben an der Stunde ein, zu der sie fällig sind).

## Entscheidung
- **Fälligkeit** = Datum der Stunde, an der die Hausaufgabe steht; vergangene werden nicht übernommen.
- **Doppelungen**: gleiche Hausaufgabe (Titel + Tag) bzw. gleiche Arbeit (Fach + Tag) zählt einmal – im Mapping (`lib/beste/map.ts`) und zusätzlich in der Datenbank (zweite ID wird an den vorhandenen Eintrag gehängt). Ein Eintrag mit mehreren IDs wird erst gelöscht, wenn keine davon mehr kommt.
- **Lernplan**: Jede Arbeit bekommt bis zu vier Schritte als Aufgaben des Kindes (`provenance = 'learning_plan'`, `tasks.plan_event_id`): Stoff sammeln → Üben → Üben Teil 2 → Probetest (letzter Schritt immer am Vortag). Weniger Tage → zusammengefasste Schritte. Verschiebt sich die Arbeit, werden offene Schritte neu verteilt, erledigte bleiben. Fällt die Arbeit weg, fällt der Plan mit (ON DELETE CASCADE).
- Rein regelbasiert, ohne KI und ohne Inhalte der Arbeit; keine Noten werden gelesen.
- `create_learning_plan(event)` (Eltern oder das Kind selbst) erlaubt später einen Plan für selbst eingetragene Arbeiten.

## Folgen
- Kinderansicht: Karte „Lernplan“ mit Fortschritt („2 von 4 ✓“) und nächstem Schritt; der heutige Schritt steht zusätzlich in „Heute zu tun“. Eltern sehen die Schritte in der Planung.
- Nächste Stufe: Projekte (Referat, Lesetagebuch) mit gemeinsam geplanten Schritten.
