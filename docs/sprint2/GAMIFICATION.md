# Spielelemente und Belohnungen im Familien-Takt (Plan, 05.12.2026)

Grundlage: Design 2 „Gemeinsamer Takt“ (freigegeben 05.12.2026) und `docs/learning/LERNMETHODEN.md` (Autonomie, Rückmeldung an Handlung und nächsten Schritt, keine isolierten Belohnungsversprechen). Ziel: Lust auf den nächsten Schritt, gemeinsames Gelingen, nie Druck oder Beschämung.

## Leitplanken (gelten für alles unten)
1. **Gemeinsam statt gegeneinander:** keine Ranglisten, kein Vergleich zwischen Geschwistern. Der Familien-Takt ist das gemeinsame Ziel.
2. **Nichts wird weggenommen:** Verdiente Sterne bleiben. Eine verpasste Aufgabe kostet nichts, sie fehlt nur.
3. **Serien ohne Schuld:** Takt-Tage zählen, ein Joker pro Woche überbrückt einen schwierigen Tag automatisch. Kein „Serie verloren!“-Alarm.
4. **Anstrengung sichtbar machen:** Texte loben das Tun („Du hast drangeblieben, 20 Minuten Mathe“), nicht Noten. Noten werden nie gelesen oder belohnt.
5. **Eltern entscheiden die Belohnungen, Kinder dürfen wünschen:** Belohnungen sind vor allem gemeinsame Erlebnisse; Geld nur, wenn Eltern es ausdrücklich so anlegen.
6. **Abschaltbar** je Kind; nichts davon geht an KI-Anbieter.

## Bausteine

### A. Familien-Takt (umgesetzt, Stufe 0)
- Takt-Zeichen auf beiden Startseiten; jede Form füllt sich mit dem Tagesanteil der Person; alle voll → das Zeichen rastet ein (Animation, kurze Vibration).
- **Takt-Tage**: Tage, an denen alles Fällige erledigt war; Anzeige „3 Takt-Tage in Folge“ (Eltern: alle Kinder; Kind: eigener Teil).

### B. Sterne (Stufe 1)
- Je erledigter Aufgabe 1 Stern, Lernplan- und Projekt-Schritt 2, „schon für morgen erledigt“ +1, Timer bis zum Ende +1.
- Server vergibt Sterne beim Abhaken (idempotent je Aufgabe, Wieder-Öffnen nimmt den Stern zurück); Kinder können sich keine Sterne geben.
- Anzeige: kleiner Zähler am eigenen Takt-Teil, kurzer Funkel-Moment beim Abhaken.

### C. Wunschziele (Stufe 1)
- Eltern legen Ziele an: **Kind-Ziel** („Kinoabend · 40 Sterne“) oder **Familien-Ziel** („Pizza-Abend · 5 Takt-Tage“).
- Kinder schlagen Wünsche vor; Eltern bestätigen, passen an oder lehnen freundlich ab.
- Fortschrittsbalken am Ziel; ist es erreicht, tippt das Kind „Einlösen“ → Bitte an die Eltern (wie die bestehenden Kind-Bitten), Eltern bestätigen „eingelöst“.

### D. Meilensteine (Stufe 2)
- Einmalige Abzeichen für echte Schritte: „Erster Lernplan geschafft“, „Projekt fertig“, „7 Schulabende Ranzen gepackt“, „Ein Monat Gefühlsbarometer“. Sammelbar im Profil, keine Seltenheitsstufen.

### E. Wochenrückblick (Stufe 2)
- Sonntagabend: „Deine Woche“ mit geschafften Aufgaben, längstem Fokus-Timer, gelernten Lernplan-Schritten und einem Satz zum nächsten Schritt – kein Zahlenvergleich mit anderen.

## Datenmodell (Stufe 1, Migration mit Freigabe)
- `star_ledger` (append-only: child, task, delta, reason, at; eindeutig je Aufgabe und Grund) – Saldo = Summe.
- `reward_goals` (family, child oder null = Familie, title, kind stars|takt_days, target, status open|reached|redeemed|archived, created_by, proposed_by_child).
- RPCs: `create_reward_goal` / `propose_reward` (Kind, max. 5 offene) / `decide_reward` / `redeem_reward` (Kind → Bitte) / `confirm_redeemed` (Eltern); Sterne nur über Trigger auf `set_task_done`.
- RLS: Kind sieht eigene Sterne und Ziele + Familienziele; Eltern alles ihrer Kinder; Patchwork-Bezugspersonen nichts davon (eigene Freigabe-Stufe später).

## Reihenfolge
1. Stufe 0 (jetzt): Takt-Zeichen, Takt-Tage. ✓
2. Stufe 1: Sterne + Wunschziele (Migration 0022, Eltern-Seite „Belohnungen“ unter Familie, Kind-Karte „Mein Ziel“).
3. Stufe 2: Meilensteine, Wochenrückblick.
