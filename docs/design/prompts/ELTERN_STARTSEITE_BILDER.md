# Bild-Prompts für ChatGPT – Eltern-Startseite (Sprint 2)

Stand 05.12.2026. Ziel: Die Startseite soll einladen und Leichtigkeit vermitteln, nicht noch mehr zu tun zeigen.
Darum nur **drei** Bildstellen: ein ruhiger Kopfbereich und zwei „Alles gut“-Momente. Die Kacheln selbst bleiben ohne Bilder; Farbe tragen dort nur die Kinderkacheln (in der Farbe, die das Kind gewählt hat).

**So geht's:** Jeden Prompt einzeln in ChatGPT (Bildgenerierung) einfügen. Ergebnis als PNG herunterladen und **über GitHub** in `apps/web/public/art/v3/parent/` hochladen, mit genau dem angegebenen Dateinamen (Branch `sprint1/familie-onboarding`). Danach baue ich sie ein. Keine ZIPs.

Gemeinsame Vorgaben (in jedem Prompt enthalten):
- Stil passend zur Kinderwelt „Sternwarte“: flache, ruhige Vektor-Illustration mit weichen Formen, leichte Körnung, keine Fotorealistik, **kein Text, keine Buchstaben, keine Logos, keine Personen mit Gesichtern**.
- Farben aus dem App-Design: Nachtblau `#0B0E1D` (Hintergrund), Tiefblau `#141A33`, Lavendel `#B9A0ED` (Akzent), warmes Sand/Licht `#F2D3A1`, gedämpftes Grün `#8FD99B` sparsam.
- Viel ruhige Fläche, damit Schrift darüber lesbar bleibt.

---

## 1. Kopfbereich „Abend über dem Familienhaus“ — `parent-hero-evening.png`

```
Erstelle eine ruhige, flache Vektor-Illustration im Querformat 1600 × 900 Pixel für den Kopfbereich einer Familien-Planer-App. Motiv: ein kleines, freundliches Haus mit spitzem Dach am rechten Bildrand, zwei warm erleuchtete Fenster, dahinter sanfte Hügel und ein weiter Abendhimmel mit wenigen Sternen und einer schmalen Mondsichel. Die linke Bildhälfte und das obere Drittel bleiben fast leer und dunkel, damit dort weiße Schrift gut lesbar ist. Farbpalette strikt: Nachtblau #0B0E1D als Grundfläche, Tiefblau #141A33 für Hügel, Lavendel #B9A0ED für Himmel-Verlauf und Sterne, warmes Licht #F2D3A1 nur in den Fenstern. Stil: flach, weiche Kanten, feine Körnung, ruhig und geborgen, keine Personen, kein Text, keine Buchstaben, kein Logo. Kein Rahmen. PNG.
```

## 2. „Alles erledigt“ — `parent-all-done.png`

```
Erstelle eine kleine, quadratische Vektor-Illustration 800 × 800 Pixel mit transparentem Hintergrund für den Moment „Für heute ist alles erledigt“ in einer Familien-Planer-App. Motiv: eine Tasse Tee mit leichtem Dampf neben einem kleinen Stapel geschlossener Bücher, darüber zwei kleine Sterne. Gefühl: Feierabend, Ruhe, Stolz ohne Übertreibung. Farbpalette strikt: Lavendel #B9A0ED, warmes Licht #F2D3A1, Tiefblau #141A33 für Konturflächen, ein Hauch Grün #8FD99B. Flacher Stil, weiche Formen, feine Körnung, keine Personen, kein Text, keine Buchstaben, kein Logo. PNG mit transparentem Hintergrund.
```

## 3. „Heute frei“ — `parent-free-day.png`

```
Erstelle eine kleine, quadratische Vektor-Illustration 800 × 800 Pixel mit transparentem Hintergrund für den Moment „Heute stehen keine Termine an“ in einer Familien-Planer-App. Motiv: ein offener Kalender-Block, dessen oberes Blatt sich wie ein Papierflieger löst und davonfliegt, darunter eine kleine Wolke. Gefühl: Leichtigkeit, Freiraum. Farbpalette strikt: Lavendel #B9A0ED, warmes Licht #F2D3A1, Tiefblau #141A33, ein Hauch Grün #8FD99B. Flacher Stil, weiche Formen, feine Körnung, keine Personen, kein Text, keine Zahlen, keine Buchstaben, kein Logo. PNG mit transparentem Hintergrund.
```

---

### Einbau (sobald die Dateien auf GitHub liegen)
- `parent-hero-evening.png` → Hintergrund des Kopfbereichs „Guten Abend …“ (dunkle Überlagerung für Lesbarkeit, `prefers-reduced-motion` ohne Bewegung).
- `parent-all-done.png` → in „Meine Aufgaben“, wenn nichts offen ist, und in Kinderkacheln bei „Alles erledigt“ (klein).
- `parent-free-day.png` → in „Als Nächstes“, wenn heute nichts mehr ansteht.
- Abnahme nur mit echtem iPhone-Screenshot (375 px), Vergleich Bild vs. App. Nicht als „Original integriert“ melden, bevor die Dateien wirklich im Repository liegen (CLAUDE.md, P0).
