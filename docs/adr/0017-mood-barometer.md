# ADR-0017: Gefühlsbarometer für Kinder

Status: angenommen (Sprint 2) · Migration `0020_mood_checkins.sql`

## Kontext
Kinder sollen einmal am Tag festhalten können, wie es ihnen ging, was gut lief, was sie besser machen wollen und was sie denken. Das berührt Gefühle und Vertrauen zwischen Kind und Eltern.

## Entscheidung
- Ein Eintrag je Kind und Tag: Gesicht 1–5 und drei freiwillige Texte (je höchstens 500 Zeichen), `shared` standardmäßig aus.
- Direkt lesen darf nur das Kind selbst (RLS). Eltern lesen über `family_moods`: das Gesicht immer, die Texte nur an Tagen, die das Kind geteilt hat. Schreiben nur Kinder (`save_mood`).
- Nichts davon geht an einen KI-Anbieter, in Mitteilungen oder Logs. Keine Auswertung, keine Diagnose, keine automatische Warnung.

## Folgen
- Kinder-Startseite: Karte „Wie war dein Tag?“ mit klarem Hinweis, wer was sieht; Eltern-Aufgaben: Gesichter der letzten Tage und geteilte Gedanken.
- Bewusst nicht gebaut: Erinnerungen ans Ausfüllen, Statistik, Weitergabe an Patchwork-Bezugspersonen.
