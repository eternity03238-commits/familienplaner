# ADR-0010: Erinnerungen per Web Push

**Status:** angenommen (01.12.2026) · **Bezug:** CLAUDE.md Leitplanken 3, 9, 10

## Entscheidung
- Standard Web Push (VAPID) über den Service Worker `/sw.js`; keine Drittanbieter-SDKs. Bibliothek `web-push` 3.6.7 (exakt gepinnt).
- iPhone/iPad: Mitteilungen nur, wenn FamilyOS auf dem Home-Bildschirm liegt (iOS ≥ 16.4). Die App erklärt das im Profil.
- Geräte-Abos in `push_subscriptions` (RLS: nur die eigene Person liest); Schreiben nur über `save_push_subscription`/`delete_push_subscription`. Max. 10 Geräte pro Person; 404/410 vom Push-Dienst löscht das Abo.
- Auslöser:
  1. **Bitte eines Kindes** an ein Elternteil: Die App des Kindes ruft `/api/push/request`; die Datenbank (`request_notice`) prüft mit dem Token des Kindes, dass es seine eigene, frische Bitte ist, und liefert einmalig den Empfänger.
  2. **Abendübersicht** für morgen (18:30 Uhr Winterzeit, Vercel Cron, nur Production): `srv_daily_digest` bildet die Leserechte der App nach (eigene, Familie, „Eltern“ nur für Erwachsene, Kinder-Termine/Aufgaben für Erziehungsberechtigte). Höchstens ein Lauf pro Tag (`srv_claim_digest`).
  3. **Test** aus dem Profil (10/Tag).
- Inhalt einer Mitteilung: nur Titel/Uhrzeit, keine Orte. Logs enthalten nur Statuscodes.
- Schlüssel (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`) erzeugt die Besitzerin unter `/einrichten/schluessel` lokal im Browser und trägt sie direkt in Vercel ein — kein Geheimnis im Chat oder in Git.
- Kindergerät in der Home-Bildschirm-App: iOS trennt deren Speicher von Safari, ein QR öffnet immer Safari. Daher sind Tickets jetzt kurze Codes (`XXXX-XXXX`, 32⁸, 10 Minuten, einmalig), die man unter `/verbinden` eintippen kann.

## Nachtrag 6.12.2026 – Offline-Start für Kindergeräte (Freigabe Katharina)

- **Service Worker:** Er speichert jetzt zusätzlich die Seitenhülle der Kinderansicht (`/explore…`, zuerst aus dem Netz, nur ohne Netz aus dem Speicher) und die statischen Dateien (`/_next/static`, Bilder; zuerst aus dem Speicher).
  - Nie zwischengespeichert werden `/api`, andere Adressen (Supabase), POST-Anfragen und Elternseiten.
- **Daten:** Auf einem **Kindergerät** liegen in `localStorage` die eigenen Aufgaben des Kindes und die Namen und Rollen der Familie.
  - Gespeichert werden von jeder Aufgabe nur Titel, Fälligkeit, Status und Fach. Freitext aus dem Hausaufgabenheft wird nicht gespeichert.
  - Elterngeräte speichern nichts.
  - Die Daten verfallen nach 7 Tagen und werden beim Abmelden gelöscht.
  - Code: `apps/web/lib/live/offline-cache.ts`.
- **Ohne Netz:** Die App zeigt einen Hinweis. Abhaken und Eintragen funktionieren erst wieder mit Netz.
- **Tests:** `tests/offline.test.ts` (Kopie und Regeln des Service Workers) und ein Browsertest mit echtem Offline-Modus (Seite und Skript aus dem Speicher, Daten nicht).

## Nachtrag 15.12.2026: Server-Takt nur bei Arbeit (Migration 0031)
Der Minuten-Takt aus 0019 rief die App rund um die Uhr jede Minute auf (~1.440 Vercel-Aufrufe am Tag, fast alle ohne
Arbeit) und versuchte eine fehlschlagende beste.schule-Verbindung tagsüber jede Minute neu. Seit 0031 fragt pg_cron
zuerst `app_private.tick_has_work()` (fälliger Timer-Alarm, fälliges beste.schule, 17:30-/20:30-Fenster noch offen) und
ruft die App nur dann auf. Nach einem Fehlschlag wartet beste.schule 30 Minuten; bei `reauth_required` gar nicht mehr,
bis die Eltern neu verbinden. Timer-Alarme kommen weiterhin spätestens in der nächsten Minute.
