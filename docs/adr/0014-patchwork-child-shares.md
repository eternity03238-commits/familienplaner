# ADR-0014: Patchwork – Kind-Freigaben per Einladungslink

Status: angenommen (Sprint 2) · Migration `0017_child_shares.sql`

## Kontext
Bezugspersonen außerhalb der Familie (anderer Elternteil im Wechselmodell, Stiefeltern, Großeltern) sollen ein Kind begleiten, ohne Familienmitglied zu werden und ohne etwas von der Familie zu sehen. `access_grants` (Bereich, Fähigkeit, Ablauf, Widerruf) und `can_access_child` existieren seit 0001/0002; der Wächter aus 0003 erlaubt Freigaben nur von verifizierten Sorgeberechtigten, unveränderlich, Widerruf endgültig.

## Entscheidung
- Sorgeberechtigte erstellen pro Kind einen Einladungslink (einmalig, 7 Tage, Token nur im URL-Fragment, gehasht gespeichert in `app_private.child_share_invites`, max. 5 offene je Kind) mit Bereichen (Hausaufgaben/Lernpläne/Projekte, Klassenarbeiten, Termine), „nur sehen“ oder „auch abhaken“, optional bis Datum. `school` wird immer ergänzt, damit der Name sichtbar ist.
- Annehmen mit eigenem Konto (`accept_child_share`); neue Konten erhalten eine Person ohne Familie. Die Freigaben werden im Namen des einladenden Elternteils ausgestellt; der Wächter lässt das nur zu, solange genau diese gültige Einladung gerade angenommen wird (transaktionslokales Flag, nur in der Funktion gesetzt).
- Abhaken mit Schreibfreigabe über `set_task_done`; keine anderen Änderungen (Titel, Fristen, Löschen).
- Sorgeberechtigte sehen alle Bezugspersonen eines Kindes und beenden Freigaben (`child_shares`, `revoke_child_share`); alles im Audit-Log.

## Folgen
- Seite `/begleiten` für Bezugspersonen; Einladen unter „Familie → Kinder“.
- Noch offen (nächste Stufe): Termine des Kindes für Bezugspersonen (Kalender-Policy über `schedule`), Eintragen durch Bezugspersonen, Umgangsplan/Wechselmodell, Hinweis an den zweiten Sorgeberechtigten per Mitteilung.
