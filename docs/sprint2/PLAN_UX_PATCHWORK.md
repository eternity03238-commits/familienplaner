# Plan: Kinderansicht, Elternansicht, Patchwork (Sprint 2)

Stand 05.12.2026 · Grundlage: Rückmeldungen nach dem ersten echten Einsatz (beste.schule verbunden).
Leitlinie: leicht, selbsterklärend, wenige Begriffe. Jede Stufe als eigener kleiner PR, Datenbank-Änderungen nur mit Freigabe.

## A. Kinderansicht

### A1. Nicht jedes Mal entsperren
**Ursache (im Code geprüft):** Die Kinder-PIN sperrt nach 15 Minuten ohne Nutzung und bei jedem Neustart der Home-Bildschirm-App (`sessionStorage`). Auf dem iPhone kommt das praktisch bei jedem Öffnen vor.
**Lösung:** Geräteschutz pro Kindergerät, von den Eltern gewählt (Profil → Kind → Gerät):
- **Eigenes iPhone (Standard):** keine PIN. Das iPhone ist schon per Face ID geschützt.
- **Geteiltes Gerät (z. B. iPad):** PIN wie bisher, optional **Face ID statt PIN** über einen Passkey auf dem Gerät (WebAuthn, funktioniert in der Home-Bildschirm-App).
- Der Wechsel in den Elternbereich bleibt immer durch das Google-Konto geschützt.
**Sicherheit:** Der echte Schutz ist die serverseitige, widerrufbare Geräteverbindung. Die PIN war immer nur eine Bedien-Sperre. Keine DB-Änderung nötig (Einstellung je Gerät, ggf. später serverseitig).

### A2. Aufgaben und Missionen trennen
Zwei klare Begriffe, überall gleich verwendet:
- **Schule** = Pflicht mit Frist: Hausaufgaben (beste.schule, Foto, selbst eingetragen), Lernplan-Schritte, Projekt-Schritte.
- **Missionen** = Routinen und freiwillige Extras: Ranzen packen, Instrument üben, Zimmer. Wiederkehrend, mit Sternen.
Zuordnung automatisch: wiederkehrende Einträge und Eltern-Routinen → Missionen, alles mit Schulbezug → Schule. Eltern können einen Eintrag umstellen (später Feld `tasks.kind`, Migration mit Freigabe).
Navigation Kind: **Heute · Schule · Missionen · Kalender** (Profil oben über das Namenskürzel).

### A3. Übersichtlichere Startseite
Die Startseite beantwortet drei Fragen, in dieser Reihenfolge:
1. **Was muss ich heute?** Eine Liste (Schule zuerst, dann Missionen des Tages), höchstens 5 sichtbar, Fortschrittsbalken.
2. **Was kommt bald?** Eine Zeile je Arbeit oder Projekt („Mathe-Arbeit Mi · Lernplan 1/4“).
3. **Fertig?** Belohnung und „Wenn du Lust hast“.
Dazu: Foto-Button nach dem ersten Mal kompakt im Kopfbereich. Termine heute als kleine Zeitleiste im Kopf statt eigener Abschnitt. Keine leeren Abschnitte.

### A4. Eigenes Design je Kind
Jedes Kind wählt im Profil eine **Welt** (z. B. Sternwarte, Expedition) und eine **Lieblingsfarbe**. Das wird pro Person gespeichert (Spalte `persons.theme`, Migration mit Freigabe), damit es auf jedem Gerät gleich aussieht. Umsetzung nur über `--fo-*`-Tokens. Design ist Darstellung, keine Berechtigung.
Hinweis P0: Als Welten stehen nur die vorhandenen SVG-Nachzeichnungen bereit. Die freigegebenen Original-PNGs liegen nicht im Repository. Für Originaltreue müssen sie per GitHub kommen.

## B. Elternansicht

### B1. Startseite „Heute in der Familie“
- Oben je Kind eine Zeile: Hausaufgaben heute (2/3), nächste Arbeit mit Lernplan-Fortschritt, laufendes Projekt.
- Darunter die gemeinsamen Termine heute und morgen.
- Abschnitt **„Braucht dich“**: Bitten der Kinder, abgelaufene Verbindungen, Konflikte (zwei Termine gleichzeitig).
- Schnell-Eintrag als fester Knopf unten.

### B2. Termine
Ein einziger Weg „+ Neu“: erst ein Satz („Friseur Do 15 Uhr nur ich“), dann Chips für **Wer** und **Wer sieht es**. Bearbeiten im selben Blatt. Wochenansicht mit einer Farbe je Person.

### B3. Google-Anmeldung zeigt eine Buchstaben-Ziffern-Adresse
**Ursache:** Die Anmeldung läuft über die technische Adresse des Datenbank-Anbieters (`…supabase.co`). Google zeigt „weiter zu cipsgfowcegvgkcvnzly.supabase.co“.
**Lösung in zwei Schritten:**
1. *Sofort, kostenlos:* In der Google Cloud Console unter Branding App-Name **familyOS**, Logo und Support-Adresse eintragen. Das kann ich wie bei Vercel im eingebauten Browser mit dir machen.
2. *Dauerhaft:* eigene Domain (z. B. `familyos.de`, rund 1 €/Monat) und Google-Anmeldung über die eigene Seite (Google Identity Services + `signInWithIdToken`). Dann steht dort „familyOS“ und die eigene Adresse. Ohne Zusatzkosten bei Supabase (die Alternative „Custom Domain“ bei Supabase kostet Pro-Plan plus Add-on).
Voraussetzung: Google-App-Prüfung (steht ohnehin aus).

### B4. Intuitivere Menüs
Eltern-Navigation: **Heute · Kalender · Aufgaben · Familie**. „Verbindungen“ verschwindet als eigener Menüpunkt.

### B5. Alles Einrichten unter „Familie“ (Profil)
- **Kinder:** je Kind eine Karte mit allem für dieses Kind: Name, Gerät verbinden und Geräteschutz (A1), Schule (beste.schule), Design (A4).
- **Erwachsene:** Partner einladen, später Patchwork-Eltern (C).
- **Kalender:** Google verbinden, wer sieht welchen Kalender.
- **Erinnerungen** und **Konto**.

## C. Patchwork-Eltern

**Ausgangslage:** Das Datenmodell trennt Konto, Person, Familie und Haushalt bereits (Leitplanke 2). Es enthält `access_grants` mit Datenbereich (`school`, `tasks`, `exams`, `projects`, `schedule`), Fähigkeit, Ablauf und Widerruf, dazu die serverseitige Prüfung `can_access_child`. Darauf baut der Vorschlag auf.

**Prinzip:** Ein Patchwork-Elternteil wird **nicht Mitglied eurer Familie**. Er bekommt eine **Freigabe für ein Kind**. Er sieht nichts von euren eigenen Terminen (Friseur bleibt privat), nur das, was zum Kind gehört und freigegeben ist.

**Rollen:**
| Rolle | Beispiel | Darf |
|---|---|---|
| Sorgeberechtigt | du, leiblicher Vater | alles zum Kind, Freigaben erteilen |
| Betreuend | Stiefelternteil, Elternteil im anderen Haushalt ohne eigenes Konto-Setup | was freigegeben ist: sehen, eintragen, abhaken |
| Gast | Oma, Babysitter | nur Termine des Kindes, zeitlich begrenzt |

**Ablauf:**
1. Ein Sorgeberechtigter tippt bei Friedrich „Weitere Bezugsperson einladen“ und wählt Bereiche (Hausaufgaben, Arbeiten & Lernpläne, Projekte, Termine des Kindes), die Fähigkeit (nur sehen oder auch eintragen und abhaken) und optional ein Ende.
2. Die eingeladene Person meldet sich mit ihrem eigenen Google-Konto an. Sie hat ihren eigenen Bereich (eigene Familie oder nur „Kinder, die ich begleite“).
3. Der zweite Sorgeberechtigte wird informiert. Jede Freigabe ist jederzeit widerrufbar und im Verlauf sichtbar.

**Wechselmodell:** Ein Umgangsplan als Serie („bei Papa: jedes 2. Wochenende“). Erinnerungen und Abend-Zusammenfassung gehen an den Haushalt, in dem das Kind gerade ist. Das Kind sieht beides zusammen, farbig markiert („bei Papa“).

**Sicherheit:** Alles serverseitig über RLS und `can_access_child`. Keine Daten des einen Haushalts im anderen außer dem freigegebenen Kind-Bereich. Audit-Einträge für Erteilen, Nutzen und Widerrufen. Kinder sehen, wer ihre Sachen sehen kann.

**Umsetzung in Stufen:** (1) Datenbank und Rechte mit Tests (Einladung, Freigabe, Widerruf, keine Leaks), (2) Oberfläche Einladen und Verwalten, (3) Umgangsplan. Laut CLAUDE.md erst nach ausdrücklicher Freigabe dieses Konzepts.

## D. Timer für eine Aufgabe

**Umsetzung:** Neben jeder offenen Aufgabe gibt es einen ⏱-Knopf. Das Kind wählt 5, 10, 15, 20 oder 30 Minuten; der passende Wert ist vorgeschlagen (Lernen und Projekte 20, sonst 15).
- Oben erscheint eine Leiste mit Restzeit, Pause und Beenden auf allen Kinderseiten. Der Bildschirm bleibt an (Screen Wake Lock).
- Die Endzeit ist auf dem Gerät gespeichert. Der Timer läuft weiter, wenn die App kurz geschlossen wird; beim Zurückkommen stimmt die Restzeit.
- Am Ende: Ton (und Vibration, wo möglich), dann „Geschafft – abhaken“ oder „5 Min mehr“.
**Grenze:** iPhone-Web-Apps können keine lokalen Erinnerungen planen. Ein Ton bei geschlossener App bräuchte eine Mitteilung vom Server zur Endzeit, also einen minütlichen Server-Job (Supabase pg_cron + Warteschlange, Migration mit Freigabe). Vorgesehen als nächste Ausbaustufe.

## Stand 05.12.2026 (umgesetzt im Branch)
- A1 eigenes iPhone ohne PIN ✓ · A2/A3 Startseite mit Schule/Missionen, Seite Schule, neues Kindermenü ✓ · A4 Farbe und Welt je Kind (Migration 0016) ✓
- B1 Eltern-Startseite „Kinder heute“ ✓ · B4 Menü Heute · Kalender · Aufgaben · Familie ✓ · B5 Familie-Seite nach Personen ✓
- C Patchwork Stufe 1+2: Einladen, Annehmen, Sehen, Abhaken, Beenden (Migration 0017, ADR-0014) ✓
- D Timer ✓
- Offen: B2 neuer Termin-Weg, B3 Google-Branding (gemeinsam im Browser) und eigene Domain, C Termine für Bezugspersonen und Umgangsplan, Server-Mitteilung am Timer-Ende.

## Reihenfolge (Vorschlag)
1. A1 Geräteschutz (schnell, keine DB) und B3 Schritt 1 Google-Branding
2. B4 + B5 Navigation und „Familie“-Seite
3. A2 + A3 Kinder-Startseite mit Schule/Missionen
4. B1 + B2 Eltern-Startseite und Termine
5. A4 Designs je Kind (Migration)
6. C Patchwork nach Konzeptfreigabe
