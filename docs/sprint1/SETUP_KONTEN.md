# Konten anlegen — Schritt für Schritt (ca. 10 Minuten)

Diese Schritte machst **du**, weil es deine Konten sind. **Kein neues Passwort nötig:** Bei Supabase und Vercel meldest du dich mit deinem GitHub-Konto an („Continue with GitHub“). Passwörter und Schlüssel **nie** in den Chat oder nach GitHub. Sie kommen später direkt in die Vercel-Einstellungen; ich zeige dir dann, wohin.

## 1. Supabase (Datenbank, Frankfurt)
1. supabase.com → „Continue with GitHub“ → „New project“.
2. Name `familyos`, Region **Central EU (Frankfurt)**, Plan Free.
3. Das Datenbank-Passwort nur in deinem Passwort-Manager speichern.
4. Mir genügt die **Projekt-URL** (`https://xxxx.supabase.co`). Sie ist nicht geheim.

## 2. (überholt, siehe Abschnitt 5) E-Mail-Anmeldung
1. Supabase → dein Projekt → **Authentication → Sign In / Providers → Email**: „Enable Email provider“ an, „Confirm email“ an.
2. **Authentication → Emails → Magic Link**: Die Vorlage soll den Code `{{ .Token }}` zeigen. Den Text passe ich später mit dir auf Deutsch an.
3. Supabase verschickt zunächst nur an Adressen aus deinem Supabase-Team und nur 2 Mails pro Stunde. Für deine Tests reicht das. Bevor dein Partner sich anmeldet, richten wir einen eigenen Mailversand (SMTP) ein. Dessen Zugangsdaten trägst du selbst direkt in Supabase ein.

## 3. Vercel (App-Hosting)
1. vercel.com → „Continue with GitHub“ → Repository `familienplaner` importieren.
2. Root Directory `apps/web`. Noch **nicht** deployen. Die Umgebungsvariablen trage ich mit dir gemeinsam ein.

## Danach
Gib mir Bescheid, sobald die Schritte erledigt sind (nur die Supabase-URL schicken). Ich verbinde dann die Vorschau, wir testen mit Testkonten, und erst nach deiner Freigabe tragt ihr eure echte Familie ein.

## Warum nicht Firebase?
Die Rechte (Familie ↔ Familie, Kind ↔ Kind) setzt die Postgres-Datenbank selbst durch (RLS) und auf GitHub prüfen sie 39 Tests. Firestore nutzt ein anderes Rechtemodell. Ein Wechsel hieße, genau diesen sicherheitskritischen Teil neu zu bauen. Supabase bietet dasselbe „Anmelden mit einem bestehenden Konto“ wie Firebase.

## 4. Datenbank über GitHub einrichten (ca. 5 Minuten)
Die Datenbankänderungen spielt ein GitHub-Workflow ein (`.github/workflows/db-deploy.yml`). Das Passwort geht dabei nie durch den Chat.
1. Supabase → dein Projekt → oben **„Connect“** → **Session pooler** → die URI kopieren. Sie sieht so aus: `postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-…pooler.supabase.com:5432/postgres`. `[YOUR-PASSWORD]` durch dein Datenbank-Passwort ersetzen.
2. GitHub → Repository → **Settings → Secrets and variables → Actions → New repository secret**. Name `SUPABASE_DB_URL`, als Wert die URI.
3. Gib mir Bescheid. Ich starte dann zuerst eine **Vorschau** (nur Anzeige, keine Änderung), zeige dir das Ergebnis und spiele erst danach ein.
4. Optional, aber empfohlen: GitHub → Settings → Environments → `supabase-production` → **Required reviewers** = du. Dann wartet jeder Lauf auf deinen Klick „Approve“.

## 5. Anmeldung in Supabase einstellen (1 Minute, keine Mails nötig)
1. Authentication → **Sign In / Providers** → **Email**:
   - „Enable Email provider“: **an**
   - „Confirm email“: **aus**
   - „Minimum password length“: **8**
   - **Save**
2. SMTP und Mailvorlagen werden **nicht** gebraucht.
3. Authentication → URL Configuration → Site URL: die Vercel-Adresse, sobald es sie gibt.

## 6. Vercel-Einstellungen (Monorepo)
Settings → Build and Deployment:
- Framework Preset **Next.js**; Build, Output und Install Command **ohne Override**. Installation und Build stehen in `apps/web/vercel.json`, das Installationsskript in `apps/web/scripts/vercel-install.sh`.
- Root Directory **`apps/web`**.
- **„Include files outside the root directory in the Build Step“: Enabled**, danach **Save**. Ohne diesen Schalter fehlen die gemeinsamen Pakete und die Lockdatei, und der Build bricht beim Installieren ab.
- Nach einer Änderung einen **neuen** Build auslösen, zum Beispiel durch einen Push. Ein „Redeploy“ eines alten Builds kann die alten Einstellungen übernehmen.

## 7. Google Kalender (OAuth)
1. console.cloud.google.com: neues Projekt `FamilyOS` anlegen und die **Google Calendar API** aktivieren.
2. Google Auth Platform: Zielgruppe **Extern**, Status **Testing**. **Testnutzer**: eure beiden Google-Adressen. Datenzugriff: `.../auth/calendar.readonly`.
3. Client vom Typ **Webanwendung** anlegen. Weiterleitungs-URI: `https://<feste Vercel-Adresse>/api/google/callback`.
4. In Vercel eintragen: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SUPABASE_SECRET_KEY` (`sb_secret_…`). Optional `GOOGLE_REDIRECT_URI` mit genau der Adresse aus Schritt 3, falls die App unter mehreren Adressen geöffnet wird. Danach neu deployen.
5. Hinweis: Im Testing-Modus muss man sich nach 7 Tagen neu mit Google verbinden. Die App zeigt das an.

## 8. Mit Google anmelden (Supabase)
1. Supabase → Authentication → Sign In / Providers → **Google**: aktivieren, dieselbe Client-ID und denselben Clientschlüssel wie in Vercel eintragen → Save. Die dort angezeigte **Callback URL** kopieren (`https://<ref>.supabase.co/auth/v1/callback`).
2. Google Cloud → Clients → `FamilyOS Vercel` → bei „Autorisierte Weiterleitungs-URIs“ zusätzlich diese Callback URL eintragen → Speichern.
3. Supabase → Authentication → URL Configuration: **Site URL** = feste Vercel-Adresse. **Redirect URLs** → „Add URL“: `https://<feste Vercel-Adresse>/**`.

## 9. Foto-Erkennung (Hausaufgabenheft) einschalten
1. Auf https://console.anthropic.com anmelden → **API Keys** → **Create Key** (Name z. B. „FamilyOS“). Unter **Billing** ein kleines Guthaben/Limit setzen.
2. Den Schlüssel **nicht** in den Chat kopieren. In Vercel → Projekt **familienplaner** → **Settings → Environment Variables**: Name `ANTHROPIC_API_KEY`, Wert = Schlüssel, Umgebungen **Preview** und **Production**, als „Sensitive“ speichern.
3. **Deployments** → letzte Vorschau → **Redeploy**.
4. Test: Kindergerät → „Hausaufgabenheft fotografieren“.

## 10. Erinnerungen einschalten
1. In der App (Vorschau-Adresse) **/einrichten/schluessel** öffnen → **Werte erzeugen**. Die Werte entstehen nur in deinem Browser.
2. In Vercel → **Settings → Environment Variables** drei Variablen anlegen (Production + Preview, „Sensitive“): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET` — jeweils über „Kopieren“. Nichts davon in den Chat.
3. **Deployments** → neueste Vorschau → **Redeploy**.
4. Jedes iPhone: Safari → Teilen → **Zum Home-Bildschirm**. FamilyOS über das neue Symbol öffnen und neu anmelden (Eltern) bzw. am Kindergerät **Mit Code verbinden** (Code steht im Ticket). Dann Profil → **Erinnerungen → Einschalten**.
5. Die Abendübersicht (18:30 Uhr) läuft erst auf der festen Adresse (Production), sobald die Version in `main` freigegeben ist. Bitten von Kindern und „Test senden“ funktionieren schon in der Vorschau.
