# Bild-Prompts für ChatGPT – Belohnungen im Familien-Takt (Stufe 1 + 2)

Stand 05.12.2026. Alle Bilder müssen aussehen, als kämen sie aus derselben Werkstatt wie das freigegebene App-Icon
`docs/design/brand/familyos-app-icon-3d.png` („Gemeinsamer Takt“). **Lade dieses Icon in ChatGPT jedes Mal als Referenzbild mit hoch** und füge den Prompt darunter ein.

**Ablage:** PNG mit transparentem Hintergrund, exakt im angegebenen Dateinamen, per GitHub nach `apps/web/public/art/v3/rewards/` (Branch `sprint1/familie-onboarding`). Keine ZIPs. Ich verkleinere und baue sie ein.

## Gemeinsame Stilvorgabe (steht in jedem Prompt)
Weiches, glänzendes 3D-Ton-Material („soft clay / gummy 3D“) wie im Referenz-Icon: runde, dicke Formen, sanfte Glanzlichter oben links, weiche Eigenschatten unten rechts, keine harten Kanten, keine Konturlinien, kein Text, keine Buchstaben, keine Zahlen, keine Gesichter, kein Logo. Licht von oben links. Farben ausschließlich aus der Icon-Palette: Violett #792DB9 (Schatten #491080), Flieder #D884E1 (Schatten #AC53A9), Koralle #F66571 (Schatten #AA2B47), Mandarine #FDB046 (Schatten #E16F28); für Gold-Momente nur Mandarine aufgehellt. Transparenter Hintergrund, Motiv zentriert, 8 % Rand frei, kein Bodenschatten außerhalb des Motivs.

---

### 1. Stern – `star.png` (1024 × 1024)
```
Referenzbild: das hochgeladene familyOS-App-Icon. Erstelle im exakt gleichen 3D-Ton-Material einen einzelnen, dicken, fünfzackigen Stern mit stark gerundeten Spitzen, leicht nach rechts gedreht (8°), in Mandarine #FDB046 mit Schattenton #E16F28, sanftes Glanzlicht oben links, wirkt weich und knautschig wie Gummi. Kein Text, keine Zahlen, kein Gesicht. Transparenter Hintergrund, 1024 × 1024 Pixel, Motiv zentriert mit 8 % freiem Rand. Licht von oben links, keine Konturlinien.
```

### 2. Stern leer – `star-empty.png` (1024 × 1024)
```
Referenzbild: das hochgeladene familyOS-App-Icon und der zuvor erzeugte Stern. Erstelle denselben Stern in identischer Form, Drehung und Größe, aber als halb transparentes, mattes, sehr helles Fliederglas (#D884E1 stark aufgehellt, 35 % Deckkraft), ohne Glanz, als „noch nicht verdient“. Transparenter Hintergrund, 1024 × 1024 Pixel, gleiche Position wie der volle Stern, damit beide deckungsgleich übereinanderliegen.
```

### 3. Wunschziel Erlebnis – `goal-experience.png` (1024 × 1024)
```
Referenzbild: das hochgeladene familyOS-App-Icon. Im exakt gleichen 3D-Ton-Material: eine kleine, runde Kinokarte und eine Popcorn-Tüte nebeneinander, Popcorn als weiche Mandarine-Kugeln, Tüte mit breiten Streifen in Koralle #F66571 und Flieder #D884E1, Karte in Violett #792DB9 mit einer ausgestanzten Raute in der Mitte (wie der Rautenausschnitt im Icon). Kein Text, keine Zahlen, keine Logos. Transparenter Hintergrund, 1024 × 1024, zentriert, 8 % Rand.
```

### 4. Wunschziel Familie – `goal-family.png` (1024 × 1024)
```
Referenzbild: das hochgeladene familyOS-App-Icon. Im exakt gleichen 3D-Ton-Material: eine runde Pizza von oben, leicht schräg, in vier gleich große Stücke geteilt, jedes Stück in einer der vier Icon-Farben (Violett #792DB9, Flieder #D884E1, Koralle #F66571, Mandarine #FDB046), die Stücke greifen leicht ineinander wie die Formen im Icon, in der Mitte eine kleine offene Raute. Kein Text, keine Zahlen. Transparenter Hintergrund, 1024 × 1024, zentriert, 8 % Rand.
```

### 5. Wunschziel Eigenes – `goal-wish.png` (1024 × 1024)
```
Referenzbild: das hochgeladene familyOS-App-Icon. Im exakt gleichen 3D-Ton-Material: ein weiches Geschenk-Päckchen in Koralle #F66571 mit dicker, gerundeter Schleife in Mandarine #FDB046, der Deckel leicht angehoben, darunter schimmert Flieder-Licht #D884E1 hervor. Kein Text, keine Zahlen. Transparenter Hintergrund, 1024 × 1024, zentriert, 8 % Rand.
```

### 6. Ziel erreicht – `goal-reached.png` (1024 × 1024)
```
Referenzbild: das hochgeladene familyOS-App-Icon. Die vier Formen des Icons in exakt gleicher Form, Farbe und Anordnung, aber leicht auseinandergezogen, und aus der offenen Raute in der Mitte steigen drei kleine weiche Mandarine-Sterne nach oben, als würde der Familien-Takt gerade einrasten und feiern. Kein Text, keine Zahlen. Transparenter Hintergrund, 1024 × 1024, zentriert, 8 % Rand.
```

### 7.–10. Abzeichen (Stufe 2) – je 1024 × 1024, runde Plakette
Gemeinsame Form: runde, dicke Ton-Plakette (Münze) mit weich abgerundetem Rand, Rand in der genannten Farbe, Innenfläche eine Stufe heller, darauf ein einfaches Symbol im gleichen Material, leicht erhaben. Transparenter Hintergrund, zentriert, 8 % Rand, kein Text, keine Zahlen.

- `badge-learning-plan.png`: Rand Violett #792DB9, Symbol ein aufgeschlagenes Heft mit einem kleinen Mandarine-Stern darüber.
- `badge-project.png`: Rand Koralle #F66571, Symbol eine kleine Rakete aus runden Formen in Flieder und Mandarine.
- `badge-backpack.png`: Rand Mandarine #FDB046, Symbol ein runder Schulranzen in Koralle mit violetter Lasche.
- `badge-mood.png`: Rand Flieder #D884E1, Symbol eine weiche Sonne halb hinter einer Wolke, ohne Gesicht.

Prompt-Vorlage für jedes Abzeichen:
```
Referenzbild: das hochgeladene familyOS-App-Icon. Erstelle im exakt gleichen weichen, glänzenden 3D-Ton-Material eine runde, dicke Plakette mit weich gerundetem Rand in [RANDFARBE MIT HEX], Innenfläche eine Stufe heller, darauf leicht erhaben: [SYMBOL]. Licht von oben links, sanfte Glanzlichter, keine Konturlinien, kein Text, keine Zahlen, kein Gesicht. Transparenter Hintergrund, 1024 × 1024 Pixel, zentriert mit 8 % freiem Rand.
```

## Prüfung vor dem Hochladen
- Liegt das Bild neben dem Icon, wirkt es wie aus einem Guss (Material, Glanz, Farben)?
- Hintergrund wirklich transparent (kein weißer oder karierter Hintergrund eingebrannt)?
- Kein Text, keine Zahlen, keine Gesichter?
