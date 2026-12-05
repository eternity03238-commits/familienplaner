# Sprint 1 — Familie einrichten mit echten Daten

Ziel: Ihr meldet euch an, legt in wenigen Minuten eure Familie an, und beide Kinder sehen auf ihrem eigenen Gerät ihren Tag. Alles bleibt sicher getrennt. Entscheidungen: ADR-0007.

## Leitlinie Bedienung
- **Ein Schritt pro Bildschirm,** eine klare Hauptaktion und ein sichtbarer Fortschritt („2 von 4“).
- **Nichts fragen, was nicht nötig ist:** Vorname reicht. Schule und Klasse sind optional und später ergänzbar.
- **Alles rückgängig machbar:** Namen ändern, Kind entfernen, Gerät abmelden. Löschen nur mit Bestätigung.
- **Sprache der Familie,** keine Technikwörter: „Gerät von Mia verbinden“ statt „Device-Pairing“.
- **Leere Seiten erklären den nächsten Schritt** („Noch keine Aufgaben. Leg die erste an.“).

## Ablauf (ca. 3 Minuten)
1. **Willkommen:** „Neu hier“: E-Mail-Adresse und Passwort festlegen (das iPhone speichert es). Es wird keine Mail verschickt.
2. **Familie:** Familienname eintippen (ein Feld), dazu der eigene Vorname.
3. **Kinder:** Vorname und Farbe/Avatar je Kind, „+ weiteres Kind“. Schule optional.
4. **Partner einladen:** Einladungslink teilen (iPhone-Teilen-Menü). Der Partner legt über den Link ebenfalls ein Konto mit E-Mail-Adresse und Passwort an und landet direkt in der Familie. Überspringbar.
5. **Kindergerät verbinden:** QR-Code am Elterngerät, Kamera am Kindergerät, Kind wählt eine 4-stellige PIN. Fertig. Überspringbar, später unter „Familie“.

## Umsetzung (kleine PRs)
1. Migration 0004 + Rollback + RLS-Tests (Kopplung, Sichtbarkeit, Familienmitglieder).
2. Supabase-Adapter für `packages/auth` (serverseitige Session-Prüfung, fail-closed) + E-Mail/Passwort-Login ohne Bestätigungsmail + Abmelden.
3. Onboarding-Bildschirme 1–4 (Design System V2, 375 px, VoiceOver, 200 % Text).
4. Kindergerät koppeln (QR, Einmalcode, PIN-Sperre, Geräteliste mit „Abmelden“).
5. Explore/Command lesen echte Daten statt Demodaten. Die Demo bleibt per Schalter erhalten.
6. CSP-Header, Rate-Limits für Kopplung, Audit-Einträge.
7. Vorschau-Deploy auf Vercel mit **Testkonten** → dann Freigabe → erst danach eure echten Daten.

## Gate (ROADMAP)
- Automatischer Test: Elternteil A sieht keine fremde Familie. Kind A sieht weder Daten von Kind B noch Elterndaten. Ein abgemeldetes Gerät verliert sofort den Zugriff. Ein abgelaufener oder benutzter Code funktioniert nicht.
- Alle Checks grün, keine echten Daten in Logs oder Git, Sichtprüfung auf dem iPhone.

## Was du tun musst
Siehe `SETUP_KONTEN.md`: zwei Konten anlegen (erledigt), Supabase einstellen (ca. 5 Minuten). Bis dahin baue und teste ich alles lokal mit Testkonten.

## Stand
- **Schritt 1 erledigt (lokal, 21.11.2026):** Migration `0004_family_onboarding.sql` mit Rollback.
  - Funktionen: `create_family`, `add_child`, `rename_person`, `rename_family`, `create_family_invite`/`accept_family_invite` (7 Tage, einmalig), `create_child_pairing_code` (10 Minuten, nur der neueste Code gilt), `revoke_child_device`, `my_family`.
  - Das Gerätekonto bindet nur der Server: `app_private.redeem_child_pairing`, ausführbar ausschließlich mit der Service-Rolle.
  - Tests: `tests/db/onboarding.test.ts` mit 10 Szenarien. Es gibt keine Datenlecks zwischen Familien, zwischen Geschwistern oder zwischen Kind und Eltern. Einladungen und Kopplungscodes funktionieren einmalig, laufen ab und werden nur als Hash gespeichert. Ein abgemeldetes Gerät verliert sofort den Zugriff. Jede Änderung erzeugt einen Audit-Eintrag ohne Geheimnisse.
  - DB-Tests lokal: 50/50. Rollback-Prüfung grün. `npm run check`: 93/93.
- **Noch nicht** auf das Supabase-Projekt der Inhaberin angewendet. Das passiert erst nach Freigabe, zusammen mit dem Login-Schritt.
- **Schritt 3 als Vorschau umgesetzt (21.11.2026):** Einrichtung unter `/einrichten`, nach der Designvorgabe der Inhaberin (Commit `e822036`).
  - Layout: links das Bild, rechts ein Schritt pro Bildschirm.
  - Ablauf: E-Mail und Code → Familie → Kinder → Partner → Kindergeräte → Zusammenfassung. In der Zusammenfassung lässt sich jeder Abschnitt mit „Ändern“ bearbeiten.
  - Das Bild zeigt Familienname und Kinder schon während der Eingabe. Am Ende blendet es von Abend zu Nacht über.
  - **Vorschau:** Es wird nichts gespeichert oder verschickt, jeder 6-stellige Code funktioniert, der QR-Code ist ein Platzhalter. Die Anbindung an Supabase (Code-Login, 0004-Funktionen, echter QR-Code) folgt als nächster Schritt.
  - Logik und Tests: `apps/web/lib/setup/flow.ts`, `tests/setup-flow.test.ts`. Die Namensregeln entsprechen denen der Datenbank.
  - Prüfungen: `design:check` 144 Kombinationen / 0 Befunde, 98/98 Tests. Screenshots in `docs/design/screenshots/sprint1/`.
- **Schritt 2 und 3 live-fähig (22.11.2026):** Die Einrichtung schaltet automatisch in den echten Modus, sobald `NEXT_PUBLIC_SUPABASE_URL` und `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` gesetzt sind. Ohne diese Werte bleibt sie Vorschau, zum Beispiel auf GitHub Pages.
  - Code-Login per E-Mail (Supabase OTP). Familie anlegen und umbenennen, Kinder anlegen und umbenennen.
  - Einladungslink: Der Token steht im URL-Fragment und wird sofort aus der Adresszeile entfernt. Der Beitritt als Partner braucht nur den Vornamen.
  - Wer schon eingerichtet ist, landet direkt in der Zusammenfassung. Eine zweite Familie entsteht nicht.
  - Fehler erscheinen als kurze deutsche Handlungsanweisung, interne Servermeldungen werden nie angezeigt.
  - Kindergeräte koppeln: im Live-Modus noch nicht freigeschaltet. Das Einlösen braucht eine Server-Route mit Service-Rolle (nächster Schritt).
  - Tests: `tests/setup-backend.test.ts`. Dazu `tests/e2e/setup-live.ts` in der CI gegen den echten lokalen Supabase-Stack: Codes kommen aus Mailpit, RPCs und RLS sind echt.
  - Bundle-Prüfung blockiert jetzt auch `sb_secret_…`-Schlüssel.
  - Datenbank-Deploy über `db-deploy.yml` (Push auf Branch `db-deploy/dry-run` bzw. `db-deploy/apply`, Secret `SUPABASE_DB_URL`), danach eine lesende RLS-Prüfung.
- **Datenbank eingespielt (22.11.2026, Freigabe der Inhaberin):** 0001 bis 0004 im Supabase-Projekt (eu-west-1) über `db-deploy.yml`, Lauf auf Commit `9918e8d`.
  - Prüfung danach: 27 Tabellen, 0 ohne RLS, 0 öffentliche Funktionen für `anon` ausführbar.
  - Noch keine Nutzerdaten. Es gibt noch keinen App-Deploy mit Live-Modus.
- **Login vereinfacht (22.11.2026, Entscheidung der Inhaberin):** E-Mail und Passwort statt Code, ohne Bestätigungsmail und ohne SMTP. Siehe ADR-0007, Punkt 2. Der E2E-Test prüft Registrierung, falsches Passwort, doppelte Registrierung und erneutes Anmelden.
- **Echte Elternansicht (22.11.2026):** Im Live-Modus zeigt `/command` nach der Anmeldung die echte Familie, ohne Demodaten und ohne Demo-Banner.
  - Startseite: „Heute“ als leerer Zustand mit Hinweis auf den Kalender, dazu „So geht es weiter“ mit offenen und erledigten Schritten.
  - Kalender und Planung erklären im leeren Zustand den nächsten Schritt. Das Profil zeigt die Mitglieder und hat „Abmelden“.
  - Neue Seite `/command/verbindungen`: Google Kalender (kommt als Nächstes), LernSax, VP Plan, beste.schule, DLS, jeweils mit ehrlichem Status, wie die Verbindung funktionieren wird und was dafür fehlt.
  - Die Kinderansicht bleibt Beispiel, mit eigenem Hinweis, bis Kindergeräte gekoppelt sind.
  - Abgemeldet oder ohne Familie: Hinweis mit Weg zu `/einrichten`.
  - Tests: `tests/live.test.ts`. Live-Screens im Browser mit simulierter Supabase-Antwort geprüft (hell/dunkel, ohne Konsolenfehler). `design:check` 156/0.
- **Google Kalender, nur lesend (23.11.2026, vorgezogen aus Sprint 2):** ADR-0008, Migration 0005.
  - In der App: „Mit Google verbinden“ unter Verbindungen. Termine erscheinen in „Heute“ und im Kalender (7 Tage). Dazu gibt es „Jetzt aktualisieren“ und „Trennen“.
  - Tests: DB 55/55 mit Vault-Nachbildung lokal, in der CI gegen echtes Supabase. Unit-Tests 112/112, Build, Bundle-Check, `design:check` 156/0, Smoke-Test.
  - Die echte Google-Anmeldung kann erst nach der Einrichtung durch die Inhaberin getestet werden.
- **Schnell eintragen (30.11.2026):** Migration 0006 mit Rollback.
  - Neue Funktionen `add_event`, `delete_event`, `add_task`, `set_task_done`, `delete_task`, alle validiert und protokolliert. Neue Sichtbarkeit `family`.
  - Satzerkennung `lib/quick/parse.ts`: deutsch, feste Regeln, ohne KI. Ergebnis ist immer eine bearbeitbare Vorschau, gespeichert wird erst nach Bestätigung, danach ist „Rückgängig“ möglich.
  - Kalender und Planung: Namensschilder, Abhaken, Löschen nur bei selbst eingetragenen Terminen.
  - Tests: DB 58/58 (`tests/db/quick-entry.test.ts`). Satzerkennung 6 Fälle, Unit-Tests 120/120. Live-Ablauf im Browser geprüft (simulierte Supabase-Antworten).
  - **Noch nicht** im Supabase-Projekt, das Einspielen wartet auf die Freigabe.
- **Kindergerät verbinden und echte Kinderansicht (30.11.2026):** Migration 0007 mit Rollback: `srv_check_pairing_code` und `srv_redeem_child_pairing`, nur für den Server.
  - Eltern: Profil → „Geräte der Kinder“ → „Gerät verbinden“ zeigt ein Ticket mit QR-Code. Es gilt 10 Minuten, ist einmal nutzbar, und die Kopplung wird automatisch erkannt. „Abmelden“ beendet den Zugriff des Geräts sofort.
  - Kind: Den QR-Code mit der Kamera scannen, `/verbinden` öffnet sich, dort „Gerät verbinden“ und eine 4-stellige PIN wählen. Danach öffnet sich der eigene Tag: Missionen zum Abhaken mit Fortschritt, die Termine von heute, Woche, Profil mit „Sperren“.
  - Server: `/api/pairing/redeem` legt ein eigenes Gerätekonto an. Das zufällige Passwort existiert nur im Server-Speicher. Ist der Code ungültig, entsteht kein Konto.
  - Die PIN ist eine Gerätesperre, gespeichert als PBKDF2-Hash nur auf dem Gerät. Nach 5 Fehlversuchen gibt es 30 Sekunden Wartezeit. Berechtigungen regeln weiterhin Sitzung und RLS.
  - Tests: DB 59/59. Der E2E-Test in der CI prüft Kopplung, Kindersicht, Abhaken, das Verbot neuer Aufgaben für Kinder und das Abmelden. Unit-Tests 121/121. Beide Seiten im Browser durchgespielt.

### 30.11. — Wiederholungen (Migration 0008)
- Termine und Aufgaben wiederholen: täglich, wöchentlich, alle 2 Wochen, monatlich; bis höchstens 12 Monate, maximal 120 Einträge.
- Serien werden als einzelne Einträge mit gemeinsamer `series_id` gespeichert (gleiche RLS wie Einzeleinträge). Uhrzeiten bleiben über die Zeitumstellung hinweg gleich (Europe/Berlin), Monatsenden werden auf den letzten Tag gekürzt.
- Satzerkennung: „jeden Dienstag“, „montags“, „alle zwei Wochen“, „14-tägig“, „monatlich“, „täglich“; „bis 20.12.“ beendet die Serie.
- Löschen: „Nur diesen“ oder „Alle ab heute“; vergangene und erledigte Einträge bleiben erhalten. Rückgängig im Hinweis entfernt die ganze Serie.
- Tests: DB 61/61, Unit 123/123, Typecheck, Lint, Build, Bundle-Check grün; 0008 down/up lokal geprüft. Screenshots 375 px: `wiederholen-vorschau.webp`, `wiederholen-loeschen.webp`.
- Offen: 0008 im gehosteten Projekt einspielen (Freigabe nötig).

### 30.11. — 0008 eingespielt, Wach-halten-Job aktiv, Google-Kalender für die Familie (0009)
- 0008 im gehosteten Projekt eingespielt (Workflow „Supabase: Migrationen anwenden“, RLS-Prüfung grün).
- PR #7 gemergt: „Supabase wach halten“ läuft Mo/Do; erster manueller Lauf erfolgreich.
- 0009: Schalter „Wer sieht welchen Kalender?“ unter Verbindungen; Standard „Nur du“. DB 62/62, Unit 123/123, Typecheck, Lint, Build, Bundle-Check grün; 0009 down/up lokal geprüft. Screenshot `kalender-familie-freigeben.webp` (375 px).
- 30.11. abends: 0009 eingespielt (29 Tabellen, 0 ohne RLS, 0 anon-Funktionen); Vercel Authentication für Previews abgeschaltet (Nutzerin).

### 01.12. — Rückmeldungen aus dem ersten Familientest (Migration 0010)
- **Partner einladen:** Die Kachel auf der Startseite führte zur Einrichtung und damit auf die Anmeldeseite. Jetzt: Karte „Partner einladen“ im Profil (Link teilen/kopieren, 7 Tage, einmalig). Die Einrichtung erkennt eine bestehende Anmeldung („Familie ändern“, „Kinder eintragen“). Der Einladungslink bleibt im Tab erhalten, bis er angenommen ist; meldet sich jemand mit einem Konto an, das schon eine eigene Familie hat, kommt eine klare Meldung statt stillem Ignorieren. Hinweis bei Google-„Zugriff blockiert“ (Testmodus) auf die E-Mail-Anmeldung.
- **Wer sieht was:** Pro Google-Kalender „Nur ich / Eltern / Alle“. Neue Sichtbarkeit `adults` (nur Erwachsene der Familie, RLS über `app_private.adult_shares_family`). Alte Schalter-Funktion bleibt kompatibel.
- **Kinder tragen selbst ein:** `add_task_by_child` — für sich (z. B. Hausaufgaben) oder als Bitte an einen Elternteil, mit Datum (Heute/Morgen/Übermorgen/Tag wählen/egal). Herkunft `provenance = 'child'` + `created_by_person_id`; Eltern sehen „selbst eingetragen“ bzw. „Bitte von … an dich“ (oben auf der Startseite). Regel 11 bleibt: Kinder ändern keine bestehenden Aufgaben/Fristen, löschen nur eigene Einträge; max. 40 neue pro Tag.
- Tests: DB 64/64, Unit 123/123, Typecheck, Lint, Build grün; 0010 down/up lokal geprüft. Screenshots 375 px: `kalender-wer-sieht-was`, `kind-aufgabe-eintragen`, `eltern-aufgaben-herkunft`, `profil-partner-einladen`.
- Offen: 0010 einspielen (Freigabe). Bis dahin: App läuft wie bisher, „Eltern“-Stufe und Kinder-Eintragen melden „wird gerade eingerichtet“.

### 01.12. abends — 0010 eingespielt; Bearbeiten, Sichtbarkeit für eigene Termine, Foto → Aufgaben (0011, ADR-0009)
- 0010 im gehosteten Projekt (29 Tabellen, 0 ohne RLS, 0 anon-Funktionen).
- 0011: `update_event` (Titel, Tag, Zeit, Ort, Wer sieht es), `set_event_audience` (auch ganze Serie), `update_task` (nur Eltern; Kinder ändern keine Fristen), `use_ai_photo_quota`.
- Bearbeiten-Stift an eigenen Terminen und an Aufgaben der Kinder; Vorschau „Mich (Eltern sehen es)“.
- Foto vom Hausaufgabenheft → geprüfte Vorschläge → ein Tipp trägt ein (ADR-0009). Braucht `ANTHROPIC_API_KEY` in Vercel (SETUP_KONTEN §9).
- Tests: DB 66/66, Unit 126/126, Typecheck, Lint, Build, Bundle-Check grün; 0011 down/up lokal. Screenshots `termin-bearbeiten`, `foto-hausaufgaben-vorschlaege` (375 px; Datumsformat im Testbrowser US).

### 01.12. abends — Erinnerungen (0012, ADR-0010)
- Service Worker, Profil-Karte „Erinnerungen“ (mit Home-Bildschirm-Anleitung), Test-Mitteilung, Sofort-Mitteilung bei Bitten von Kindern, Abendübersicht per Vercel Cron (Production).
- Startseite „/“ leitet im Live-Betrieb direkt zu Eltern-/Kinderansicht bzw. Anmeldung (Home-Bildschirm-App startet dort). PNG-Symbole für den Home-Bildschirm.
- Kindergerät-Tickets als kurze Codes zum Eintippen (`/verbinden`), da die Home-Bildschirm-App getrennten Speicher hat.
- Schlüssel-Generator `/einrichten/schluessel` (nur im Browser).
- Tests: DB 67/67, Unit 128/128, Typecheck, Lint, Build, Bundle-Check grün; 0012 down/up lokal; im Browser erzeugte Schlüssel mit web-push gegengeprüft. Echter Versand an ein iPhone ist hier nicht testbar (kein Gerät, Push-Dienste von hier nicht erreichbar) → Abnahme am iPhone.

### 05.12. — Kinderansicht neu, beste.schule (0013, ADR-0011)
- Kinderansicht: Foto zuerst, „Heute zu tun“ nur heute/überfällig, bei „alles geschafft“ Vorarbeiten (ohne wiederkehrende Routinen) + Projekte-Link, „Erledigt“ eingeklappt.
- beste.schule: OAuth-Client „familyOS“ (ID 264, PKCE) im Eltern-Konto angelegt; Anbindung pro Kind unter Verbindungen; Hausaufgaben → Missionen, Klassenarbeiten → Kalender; keine Noten.
- Tests: DB 68/68, Unit 135/135, Typecheck, Lint, Build, Bundle-Check grün; 0013 down/up lokal. Echter Abruf bei beste.schule erst nach dem Einspielen am Gerät testbar.
- Als Nächstes: Lernplan je Klassenarbeit (Stufe 2), Projekte erkennen und mit dem Kind planen (Stufe 3).
