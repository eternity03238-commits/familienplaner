# ADR-0011: beste.schule – nur Hausaufgaben und Klassenarbeiten lesen

**Status:** angenommen (05.12.2026) · **Bezug:** CLAUDE.md Leitplanken 3, 6, 7, 10, 11 · Connector-Freigabe durch die Besitzerin am 05.12.2026

## Kontext
beste.schule bietet offiziell OAuth-Clients für eigene Apps an (Benutzerkonto → API). Wir haben den Client **„familyOS“ (ID 264, PKCE, ohne Client-Secret)** mit den Rücksprung-Adressen der Vorschau und der festen Adresse angelegt. Die Plattform behält sich vor, Apps zu sperren, und bittet um Kontakt bei Veröffentlichung für viele Nutzer – für eine Familie passt das.

## Entscheidung
- **Anmeldung:** Authorization Code + PKCE (`/oauth/authorize`, `/oauth/token`), Elternteil verbindet pro Kind. Das Kind steckt im einmaligen OAuth-State; beim Speichern prüft die DB die Erziehungsberechtigung.
- **Tokens** (Access/Refresh) liegen als Bündel in Supabase Vault; Erneuerung vor Ablauf; nie geloggt.
- **Lesen:** `/api/students` (Zuordnung Kind über Vornamen bzw. einziges Kind), `/api/journal/lessons?include=notes.type&filter[range]=…&filter[student]=…` (−7…+28 Tage).
- **Datenminimierung:** `lib/beste/map.ts` übernimmt nur Einträge vom Typ *Hausaufgabe* und *Klassenarbeit* (inkl. Leistungskontrolle/Test). Stundeninhalte, Noten, Lehrkräfte, Räume, Vertretungstexte verlassen die Funktion nie.
- **Hausaufgabe → Aufgabe** des Kindes (`provenance = 'beste_schule'`, Fach), Frist = nächste Stunde im selben Fach (sonst +7 Tage). Kinder können Schul-Hausaufgaben abhaken, nicht löschen und keine Fristen ändern (Regel 11).
- **Klassenarbeit → ganztägiger Familientermin** des Kindes.
- **Idempotenz:** `external_resource_mappings` (homework/exam); was im Fenster verschwindet, wird entfernt – erledigte Aufgaben bleiben.
- **Abgleich:** beim Verbinden, beim Öffnen der Eltern-App (älter als 2 h), „Jetzt aktualisieren“, und vor der Abendübersicht.
- **Trennen** löscht Tokens und offene importierte Einträge.

## Folgen / offen
- Frist-Annahme „nächste Stunde“ ist eine Heuristik; Eltern können die Frist bearbeiten.
- Lernpläne für Klassenarbeiten und Projekt-Erkennung folgen als eigene Stufen (siehe PLAN).
