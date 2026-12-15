# ADR-0009: Foto vom Hausaufgabenheft → Aufgaben-Vorschläge

**Status:** angenommen (01.12.2026) · **Bezug:** CLAUDE.md Leitplanken 4, 5, 10, 11

## Kontext
Kinder der 5. Klasse schreiben Hausaufgaben ins Heft. Abtippen ist die größte Hürde für „Kinder tragen selbst ein“.

## Entscheidung
- Das Kind (oder ein Elternteil) fotografiert die Seite. Das Gerät verkleinert das Bild auf max. 1600 px JPEG (entfernt dabei EXIF/Standort).
- `POST /api/ai/homework` prüft die Anmeldung über die Datenbank mit dem Token des Nutzers (`use_ai_photo_quota`, 20 Aufrufe/Person/Tag, Audit-Eintrag) und sendet **nur das Foto und das heutige Datum** an das Modell (Anthropic Messages API, Modell per `ANTHROPIC_MODEL`, Standard `claude-sonnet-5-5`). Keine Namen, keine Familiendaten, kein Speichern des Bildes.
- Das Modell darf nur über ein Werkzeug (`save_homework`) antworten. `packages/ai/src/homework.ts` validiert mit Zod, entfernt Leeres/Doppeltes, verwirft Daten außerhalb von gestern…+1 Jahr, max. 15 Vorschläge.
- Nichts wird automatisch gespeichert: Das Kind sieht die Vorschläge, kann Text/Datum ändern oder abwählen; gespeichert wird über die bestehende RPC `add_task_by_child` (Herkunft `child`, Eltern sehen „selbst eingetragen“).
- Kein KI-Zugriff auf SQL; keine Tool-Calls mit Seiteneffekten.
- Ohne `ANTHROPIC_API_KEY` antwortet die Route `503 not_configured`; die App zeigt eine klare Meldung.

## Folgen
- Kosten pro Foto im Cent-Bereich; Tageslimit begrenzt Missbrauch.
- Logs enthalten nur Statuscodes.
- Später möglich: Elternbrief-Foto → Termin-Vorschlag (gleiches Muster).
