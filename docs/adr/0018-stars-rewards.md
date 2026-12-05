# ADR-0018: Sterne und Wunschziele (Familien-Takt, Stufe 1)

Status: angenommen (Sprint 2) · Migration `0022_stars_rewards.sql` · Plan: `docs/sprint2/GAMIFICATION.md`

## Entscheidung
- `star_ledger` (nur lesen per RLS: Kind selbst, verifizierte Sorgeberechtigte). Schreiben nur über den Trigger `tasks_award_stars` beim Wechsel auf „erledigt“: Aufgabe 1, Lernplan-/Projektschritt +1, vor dem Fälligkeitstag +1; je Aufgabe und Grund einmalig (`unique(task_id, reason)`). Wieder öffnen löscht die Sterne dieser Aufgabe – erneutes Abhaken gibt sie zurück, nie doppelt.
- `reward_goals`: Eltern legen Ziele für ein Kind oder die Familie an (Sterne oder Takt-Tage, 1–1000); Kinder schlagen Wünsche vor (max. 5 offen); Eltern nehmen an (mit Ziel-Wert) oder lehnen ab; Kind löst ein, wenn erreicht (Server prüft), Eltern bestätigen „eingelöst“.
- Fortschritt zählt ab Start des Ziels; Einlösen zieht nichts ab. Takt-Tage = Tage, an denen alle Kinder der Familie alles Fällige erledigt hatten.
- Sichtbarkeit: Kinder sehen eigene und Familienziele, nie die von Geschwistern; Patchwork-Bezugspersonen sehen nichts davon. Alles im Audit-Log.

## Folgen
- Kind: Karte „Meine Sterne“ mit Zielen, Einlösen und Wunsch; „+1 ★“ beim Abhaken.
- Eltern: Familie → Belohnungen; Hinweis „Braucht dich“ auf der Startseite.
- Offen (Stufe 2): Timer-Bonus, Meilensteine, Wochenrückblick, Joker-Logik für Takt-Tage, Bilder laut `docs/design/prompts/BELOHNUNGEN_BILDER.md`.
