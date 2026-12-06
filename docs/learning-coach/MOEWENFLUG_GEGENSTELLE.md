# Möwenflug – Gegenstelle für den familyOS-Einstieg

**Live (6.12.2026, Nachmittag):** Auf Wunsch von Katharina in Möwenflug `main` zusammengeführt (Fast-Forward, Commit `0a0900d`). In familyOS ist die Verbindung standardmäßig eingeschaltet; mit `NEXT_PUBLIC_MOEWENFLUG_ENABLED=0` lässt sie sich abschalten.
- **Rückweg:** führt zu der familyOS-Adresse, von der das Kind kam, aber nur bei einer familyOS-Adresse (Vercel-Projekt `familienplaner`). Bei jeder anderen Adresse greift der Rückfall `FOS_BASE`.
- **Browsertest:** 21/21 bestanden.
- **iPhone-Prüfung:** steht weiter aus.

**Umgesetzt (6.12.2026):** Branch `feature/familyos-einstieg`, Commit `298b4f9`, Draft-PR eternity03238-commits/Englisch-_5thclass#1.
- Abweichend vom Vorschlag unten: Eine bereits offene App reagiert auch auf eine bloße Änderung des Fragments (`hashchange`).
- Der Rückweg zeigt auf `FOS_BASE` (familyOS-Vorschau). Diese Adresse muss vor der Produktion angepasst werden.
- Browsertest `tools/familyos-einstieg-test.py` (Chromium headless, 390 px): **18/18 bestanden.**
- Offen: iPhone-Prüfung (Abschnitt unten), Merge nach Freigabe, danach `NEXT_PUBLIC_MOEWENFLUG_ENABLED=1` in familyOS.

Ursprünglicher Stand 2026-12-06: Diese Sitzung konnte das Repository zunächst nur **lesen**.
Die familyOS-Seite ist fertig und **deaktiviert** (`NEXT_PUBLIC_MOEWENFLUG_ENABLED` nicht gesetzt). Folgendes muss in
Möwenflug umgesetzt werden, bevor die Aktion „In Möwenflug üben“ eingeschaltet wird.

## Geprüfter Ist-Stand (Möwenflug @ `e7e7680`)

| Thema | Befund |
|---|---|
| App | Eine Datei `index.html`, PWA `manifest.webmanifest` mit `start_url: "./"`, `scope: "./"`. |
| Lernstand | `localStorage`: `wortgalaxie-v2` (Produktion), `moewenflug-beta-v2` (Beta/Sandbox), Altlast `wortgalaxie-v1`; außerdem `moewenflug-family`, `moewenflug-ptour`. **Nicht ändern** – sonst geht der Lernstand verloren. |
| Lektions-IDs | `PLANETS`: `haus`, `u1`, `ich`, `fam`, `sch`, `sea`, `far`, `tie`, `ver`, `zim`, `hal` (stabil, in familyOS als `MOEWEN_LESSONS` hinterlegt). |
| Karteikarten | Aktion `placeCards` → `startDeckKey("kid", pid)`; Auswahl über `openDeck("kid")`. |
| Leuchtturm | Test-Karte mit Leuchtturm (`renderTestCard`, `lighthouse()`); „Test-Training“ = Aktion `startTest` (setzt voraus, dass ein Test eingetragen ist, `testActive()`). |
| Start | Am Ende von `index.html`: `famBoot()`, sonst `show("home")` bzw. Onboarding (`renderOnboard`). |
| Hash | `location.hash` wird bereits für `#familie=<code>` (Familien-Verknüpfung) gelesen – der neue Einstieg darf das nicht stören. |
| Adresse | **Nicht verifiziert.** README nennt keine Adresse. Vermutet GitHub Pages `https://eternity03238-commits.github.io/Englisch-_5thclass/` – vor dem Einschalten im Browser prüfen. |

## Vertrag `familyos-v1` (in familyOS umgesetzt und getestet: `packages/planning/src/learning/moewenflug.ts`)

```
<MOEWENFLUG_URL>#familyos-v1?mode=flashcards|lighthouse[&lesson=<id>]&return=<relative Route>
```

- `mode` Pflicht, nur `flashcards` oder `lighthouse`; sonst normaler App-Start.
- `lesson` optional, nur bekannte IDs aus `PLANETS`; unbekannt/veraltet → Karteikarten-Auswahl.
- `return` nur `/explore`, `/explore/missionen`, `/explore/schule` oder `/explore/schule?aufgabe=<uuid>`; sonst `/explore`.
- Unbekannte Schlüssel → der ganze Einstieg wird ignoriert. Keine Namen, Texte, Antworten oder Noten im Link.

## Einzubauender Code (Vorschlag, direkt vor dem Start-Block am Ende von `index.html`)

```js
/* familyOS-Einstieg (Vertrag familyos-v1). Lernstand und Speicherschlüssel bleiben unverändert. */
const FOS_BASE = "https://familienplaner-git-sprint1-familie-onboarding-katschi.vercel.app"; /* pro Umgebung setzen */
const FOS_LESSONS = new Set(["haus","u1","ich","fam","sch","sea","far","tie","ver","zim","hal"]);
const FOS_RET = /^\/explore(\/(missionen|schule))?(\?aufgabe=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?$/;
function fosParse(h){
  if (!h.startsWith("#familyos-v1?")) return null;
  const p = new URLSearchParams(h.slice(13));
  for (const k of p.keys()) if (!["mode","lesson","return"].includes(k)) return null;
  const mode = p.get("mode"); if (mode !== "flashcards" && mode !== "lighthouse") return null;
  const lesson = FOS_LESSONS.has(p.get("lesson")) ? p.get("lesson") : null;
  const ret = FOS_RET.test(p.get("return") || "") ? p.get("return") : "/explore";
  return { mode, lesson, ret };
}
let FOS = fosParse(location.hash);
if (FOS){ try { sessionStorage.setItem("fos-entry", JSON.stringify(FOS)); history.replaceState(null, "", location.pathname + location.search); } catch(e) {} }
else { try { FOS = JSON.parse(sessionStorage.getItem("fos-entry") || "null"); } catch(e) {} }   /* nach dem Onboarding */
function fosGo(){
  if (!FOS || !(S && S.name && S.gull)) return false;            /* erst nach Onboarding */
  try { sessionStorage.removeItem("fos-entry"); } catch(e) {}
  document.body.dataset.fosReturn = FOS_BASE + FOS.ret;          /* „Zurück zu meiner Aufgabe“-Knopf zeigt hierhin */
  if (FOS.mode === "flashcards") { if (FOS.lesson) startDeckKey("kid", FOS.lesson); else openDeck("kid"); }
  else if (testActive()) ACT.startTest(); else show("home");    /* Leuchtturm-Karte steht auf dem Hafen */
  return true;
}
```

Und im Start-Block: `if (!famBoot()){ if (fosGo()) {} else if (BETA) show("start"); … }` sowie nach Abschluss des
Onboardings (`onboardGo`) einmal `fosGo()`. Ein fester Knopf „Zurück zu meiner Aufgabe“ (`<a href>` aus
`document.body.dataset.fosReturn`, nur wenn gesetzt) in der Kopfzeile von Karteikarten und Test-Training.

## Abnahme vor dem Einschalten (manuell, iPhone)

1. Safari und – falls installiert – Möwenflug-Web-App: Lernstand vor und nach dem Aufruf gleich (Sterne, Möwenstufe).
2. `mode=flashcards&lesson=u1` → Karteikarten Unit 1; `lesson=xyz` → Auswahl; `mode=lighthouse` → Test-Training bzw. Hafen.
3. Erststart ohne Lernstand: Onboarding endet in der angeforderten Übung.
4. „Zurück zu meiner Aufgabe“ öffnet die familyOS-Aufgabe; gelöschte Aufgabe → Aufgabenübersicht (familyOS prüft das).
5. Manipulierte Fragmente (`return=https://…`, `//…`, unbekannte Schlüssel) → kein Sprung nach außen.
6. Öffnet die installierte iPhone-Web-App den Link in Safari mit separatem Lernstand: dokumentieren und Einstieg für
   diesen Weg nicht einschalten.

Danach in Vercel setzen: `NEXT_PUBLIC_MOEWENFLUG_URL=<geprüfte Adresse>`, `NEXT_PUBLIC_MOEWENFLUG_ENABLED=1`.
