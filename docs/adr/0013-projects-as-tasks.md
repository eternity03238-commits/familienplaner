# ADR-0013: Projekte als Aufgaben mit Schritten

Status: angenommen (Sprint 1) · Migration `0015_projects.sql`

## Kontext
Kinder sollen größere Sachen (Referat, Plakat, Lesetagebuch) erkennen und gemeinsam mit den Eltern in kleine Schritte zerlegen. Aus 0001 gibt es ungenutzte Tabellen `projects`/`project_steps`; deren Schritte haben aber keine Tage und tauchen daher weder in „Heute zu tun“ noch in der Abend-Erinnerung noch in der Eltern-Planung auf.

## Entscheidung
- Ein Projekt ist eine normale Aufgabe; Schritte sind Aufgaben mit `parent_task_id` (ON DELETE CASCADE). Leserechte = die der Aufgaben (RLS unverändert).
- `plan_project(task, steps)`: das Kind selbst oder ein verifizierter Sorgeberechtigter; höchstens 8 Schritte, Tage zwischen gestern und der Projektfrist; die Frist selbst wird nicht verändert (Leitplanke 11). Offene Schritte werden ersetzt, erledigte bleiben. 30 Änderungen pro Tag, Audit-Eintrag `project.planned`.
- Erkennung rein im Client (`lib/live/projects.ts`): Projektwort im Titel oder Frist ≥ 7 Tage entfernt. Vorschläge je Art, gleichmäßig bis zum Vortag verteilt; das Kind passt sie an.
- `projects`/`project_steps` bleiben bis zu einer Datenmodell-Konsolidierung unverändert (in `DATA_MODEL.md` als ungenutzt geführt).

## Folgen
- Kinderansicht: Seite „Projekte“ (noch zu planen · geplant mit Fortschritt · neues Projekt), Hinweis auf der Startseite bei erkanntem Projekt. Schritte des Tages stehen in „Heute zu tun“.
