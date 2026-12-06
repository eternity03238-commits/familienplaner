# ADR-0015: Aufgabentypen, Routinen nach Wochentagen, verpasste Aufgaben

Status: angenommen (Sprint 2) · Migrationen `0018_tasks_kind_days.sql`, `0021_missed_tasks.sql`

## Kontext
Rückmeldung nach dem ersten echten Einsatz: tägliche Routinen (Dehnübungen, Ranzen packen) überfluten die Elternliste, „Ranzen packen“ ist freitags und samstags unnötig, Eltern wollen sehen, wann etwas erledigt wurde und was liegen blieb, und verpasste Routinen sollen nicht am nächsten Tag doppelt erscheinen.

## Entscheidung
- `tasks.kind` ('school' | 'routine', sonst entscheidet die App aus Herkunft, Fach und Schulwörtern). Setzen nur Sorgeberechtigte (`set_task_kind`), auf Wunsch für die ganze Serie. Serien sind standardmäßig Routinen.
- `tasks.done_at` wird beim Abhaken gesetzt. Der Schutz-Trigger aus 0003 erlaubt Kindern weiterhin nur Status, Änderungszeit und jetzt auch diese Zeit; Fristen und Titel bleiben gesperrt (Leitplanke 11).
- Neue Wiederholungen für Aufgaben: `schoolnights` (So–Do) und `schooldays` (Mo–Fr). `set_series_days` wendet eine Regel auf eine bestehende Serie an und löscht nur offene künftige Termine an anderen Tagen.
- Verpasste Routinen werden nicht übertragen (Kinderansicht: nur der heutige Termin einer Serie; Hausaufgaben bleiben bis erledigt). Eltern sehen sie unter „Nicht geschafft – letzte 7 Tage“.
- 20:30 Uhr (Server-Takt, ADR-0016): je Sorgeberechtigtem eine Mitteilung „Heute nicht geschafft (n)“ mit Kind und Titeln, höchstens einmal pro Tag (`srv_claim_missed`). Nur verifizierte Sorgeberechtigte; keine Patchwork-Bezugspersonen.
- `request_school_refresh`: Kind oder Eltern stoßen einen beste.schule-Abgleich an (höchstens alle 15 Minuten); der Takt holt ihn ab. Lernpläne heißen bei Tests „…-Test“ (beste.schule „Sonstige Leistung“ nur mit Fach und Datum, nie mit Text).

## Folgen
- Eltern-Seite „Aufgaben“ je Kind: heute erledigt (mit Uhrzeit) und offen, Schule nach Datum, Routinen als eine Zeile je Serie, Woche erledigt, nicht geschafft.
- Offen: Uhrzeit der Abendmitteilung und Abschalten pro Elternteil als Einstellung.
