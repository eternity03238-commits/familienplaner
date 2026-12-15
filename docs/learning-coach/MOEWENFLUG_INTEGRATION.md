# Opus 5.5 / Claude Code – Möwenflug mit familyOS verbinden

Dieser Auftrag ergänzt [OPUS_5_5_HANDOFF.md](OPUS_5_5_HANDOFF.md) und präzisiert den Englisch-Lernweg in [SPEC.md](SPEC.md). Beginne die Implementierung mit diesem Teilauftrag. Der allgemeine Karteikarten-Lernweg bleibt für andere Fächer verfügbar. Englisch-Vokabeln und Englisch-Testvorbereitung verwenden die vorhandenen Übungen von [Möwenflug](https://github.com/eternity03238-commits/Englisch-_5thclass).

## Ablauf für das Kind

1. familyOS zeigt auf einer offenen Englisch-Aufgabe die Aktion **In Möwenflug üben**. Frist, Titel und Abschluss bleiben in familyOS.
2. Vokabelaufgaben öffnen Karteikarten, Englisch-Testvorbereitung öffnet den Leuchtturm. Wähle eine Lektion nur anhand einer expliziten Zuordnung zu einer vorhandenen stabilen Möwenflug-ID. Unbekannte Themen und veraltete IDs führen zur passenden Übungsauswahl.
3. Möwenflug zeigt bei einem Start aus familyOS **Zurück zu meiner Aufgabe**. Die Aufgabe bleibt beim Öffnen unverändert. Nach der Rückkehr kann das Kind sie über die übliche Aktion als erledigt markieren. Falls familyOS einen eigenen Übungsstatus benötigt, führe „Geübt“ getrennt vom Aufgabenabschluss.
4. Eine automatische Ergebnisübertragung ist ein späteres Arbeitspaket. V1 übermittelt weder Namen noch Aufgabenbeschreibung, Antworten, Noten oder Lernstatistiken.

## Umsetzung in beiden Repositories

- Ermittle den aktuellen familyOS-Integrationsstand. Der Docs-Branch enthält unter `apps/web/components/explore/Today.tsx` den Einstieg in die Explore-Demo. Prüfe den tatsächlichen Einstieg in die Aufgabenkarte und das Aufgabendetail auf dem Implementierungsbranch. Setze dort dieselbe typisierte Zuordnung ein. Eine unbekannte Fach- oder Aufgabenklassifikation behält ihren normalen Lernweg.
- Ermittle die tatsächlich genutzte Möwenflug-Adresse, einschließlich Pfad, aus der Bereitstellung. Prüfe dieselbe Adresse in Safari und in der installierten iPhone-App mit einem vorbereiteten lokalen Testprofil. Bewahre Origin, bestehende Speicherschlüssel und PWA-Scope. Die Zieladresse war bei der Planung nicht verifiziert.
- Füge in Möwenflug einen Einstieg in `index.html` hinzu, der nach dem Laden des vorhandenen Lernstands die bestehende Karten- oder Leuchtturm-Navigation öffnet. Bei Erststart den Einstieg bis nach dem Onboarding merken. Verwende URL-Fragmente mit einer versionierten, strikten Parameterliste. Beispiel für den vorgeschlagenen Vertrag: `#familyos-v1?mode=flashcards&lesson=<bestehende-ID>&return=<relative-aufgabenroute>`. Für den Leuchtturm gilt `mode=lighthouse`. Ohne gültige Lektion wird die Übungsauswahl geöffnet. Ohne gültigen Modus greift der normale App-Einstieg.
- Konstruiere den Rücksprung aus einer vertrauenswürdigen, umgebungsbezogenen familyOS-Basisadresse und einer in Form und Pfad erlaubten relativen Aufgabenroute. Verwerfe fremde Hosts, Protokolle, protokollrelative Pfade und ungültige Routen. Nutze bei nicht mehr sichtbarer Aufgabe die normale Aufgabenübersicht. Prüfe beim Anzeigen der Aufgabe die bestehenden Zugriffsrechte. Für einen konkreten Rücksprung nur eine nicht personenbezogene, undurchsichtige Referenz verwenden. Falls der bestehende Routenvertrag das nicht erlaubt, in V1 zur Aufgabenübersicht zurückkehren.
- Konfiguriere die Möwenflug-Adresse pro Umgebung. Aktiviere die Aktion erst mit erreichbarer Adresse und geprüftem Navigationsvertrag. Bei deaktivierter Integration bleibt die bisherige familyOS-Aufgabenbearbeitung verfügbar. Setze zuerst den kompatiblen Möwenflug-Einstieg um, dann die familyOS-Aktion. Arbeite in beiden Repositories auf eigenen Implementierungsbranches. Übergib die Commits und Prüfergebnisse gemeinsam.

## Abnahme

| Fall | Erwartetes Ergebnis |
|---|---|
| Englisch-Vokabeln, gültige Lektion | Karteikarten zur zugeordneten Lektion öffnen. |
| Englisch-Vokabeln, Lektion fehlt oder ist veraltet | Karteikarten-Auswahl öffnet. |
| Englisch-Testvorbereitung | Leuchtturm öffnet. |
| Erster Start | Onboarding endet in der angeforderten Übung oder ihrer Auswahl. |
| Vorhandener Lernstand | Lernstand ist vor und nach dem Aufruf verfügbar. Prüfe Safari und installierte Web-App separat. |
| Rückkehr aus geöffneten Übungen | Gültige familyOS-Aufgabe öffnet. Bei gelöschter oder unsichtbarer Aufgabe öffnet die Aufgabenübersicht. |
| Öffnen, Abbrechen oder Zurückkehren | Aufgabenstatus bleibt bis zur ausdrücklichen Aktion des Kindes gleich. |
| Manipuliertes Fragment | Keine Weiterleitung zu fremden Adressen und keine Umgehung bestehender Berechtigungen. |
| Andere Fächer, unbekannter Aufgabentyp, deaktivierte Integration | Bisherige Bearbeitung bleibt verfügbar. |

Prüfe Parser und Zuordnung mit automatisierten Tests. Prüfe den vollständigen Ablauf manuell auf dem iPhone, einschließlich Rückkehr aus Safari und aus beiden installierten Web-Apps, falls vorhanden. Wenn die installierte Web-App den Link im Browser öffnet und dort einen separaten Lernstand zeigt, dokumentiere den beobachteten Ablauf und aktiviere die Integration für diesen Einstieg erst nach einem erfolgreichen Nachtest. Melde tatsächliche Befehle, Geräteergebnisse und beide Commit-SHAs.
