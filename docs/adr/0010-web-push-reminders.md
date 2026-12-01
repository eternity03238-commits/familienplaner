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
