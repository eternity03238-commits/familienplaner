# ADR-0016: Fokus-Timer mit Server-Alarm und Minuten-Takt

Status: angenommen (Sprint 2) · Migration `0019_timer_alarms_tick.sql`

## Kontext
iPhone-Web-Apps können keine lokalen Erinnerungen planen. Ein Timer, der nur in der App klingelt, bleibt stumm, sobald die App im Hintergrund ist. Vercel-Cron im Hobby-Tarif läuft nur täglich und nur in der Produktion; die Familie nutzt die Vorschau.

## Entscheidung
- Gerät speichert die Endzeit (läuft im Hintergrund weiter), zeigt eine Fokus-Ansicht oder eine Leiste über dem Menü, klingelt in der App dreimal (Web Audio, beim Start-Tippen freigeschaltet) und vibriert, wo möglich.
- `timer_alarms` (ein Timer je Person, RLS: nur eigene) und `set_timer_alarm`/`cancel_timer_alarm`; der Server versendet fällige Alarme als Web-Push (`srv_claim_timer_alarms`, jeder Alarm einmal).
- Takt: Supabase `pg_cron` ruft jede Minute per `pg_net` `/api/cron/tick` auf. Der Aufruf trägt einen Zufallsschlüssel, der nur im Supabase Vault liegt (in der Migration erzeugt, nie in Git); die App prüft ihn über `srv_tick_ok`. Ziel-Adresse in `app_private.settings.tick_url` (Vorschau; bei Produktiv-Freigabe per UPDATE umstellen).
- Der Takt erledigt außerdem: beste.schule-Abgleich (alle 2 Std. 6–21 Uhr und auf Anfrage), Abend-Übersicht 17:30 (einmal täglich, auch neben Vercel-Cron), verpasste Aufgaben 20:30 (ADR-0015).

## Folgen
- Alarm im Hintergrund setzt eingeschaltete Mitteilungen auf dem Kindergerät voraus; die Fokus-Ansicht weist darauf hin.
- Geprüft am 05.12.2026: Test-Timer wurde vom Takt als gesendet markiert. Zustellung auf dem iPhone durch die Familie zu bestätigen.
- Ohne `pg_cron`/`pg_net` (lokale Tests) entstehen nur Tabellen und Funktionen.
