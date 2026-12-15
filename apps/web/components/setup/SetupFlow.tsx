"use client";
/**
 * Family setup (Sprint 1). Layout from the owner's design (commit e822036): scenic art panel that
 * personalises while you type + one step per screen with a progress bar. Preview mode: nothing is sent
 * or stored; the real flow calls the 0004 RPCs through the same steps.
 */
import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, Copy, Loader2, Plus, QrCode, Share2, Smartphone, X } from "lucide-react";
import { artUrl } from "../../lib/art/paths.ts";
import { BrandLogo } from "../BrandLogo.tsx";
import { usePrefs } from "../Prefs.tsx";
import * as flow from "../../lib/setup/flow.ts";
import { inviteLink, readInviteToken, readOAuthReturn, setupBackend, SetupError, type SetupBackend } from "../../lib/setup/backend.ts";
import { getSupabase, supabaseConfig } from "../../lib/supabase/browser.ts";
import styles from "../../app/einrichten/setup.module.css";

/** Build-time decision (public env vars are inlined), identical on server and client: no hydration mismatch. */
const LIVE = supabaseConfig() !== null;
/** Invite token captured once from the URL fragment on the client; the server snapshot is always null. */
const INVITE_KEY = "familyos.invite";
/** Invite token from the URL fragment, or kept across the Google sign-in round trip (this tab only). */
const INVITE = typeof window === "undefined" ? null : readInviteToken(window.location.hash) ?? (() => {
  try { const t = sessionStorage.getItem(INVITE_KEY); return t ? readInviteToken(`#einladung=${t}`) : null; } catch { return null; }
})();
/** Result of returning from Google (?code=… or ?error=…), captured once at page load. */
const OAUTH = typeof window === "undefined" ? null : readOAuthReturn(window.location.search);
const noSubscribe = () => () => {};
let backendInstance: SetupBackend | null = null;
const getBackend = () => (backendInstance ??= setupBackend());
const CHILD_TONES = ["school", "sport", "family"] as const;
const tone = (i: number) => CHILD_TONES[i % CHILD_TONES.length];

export function SetupFlow() {
  const { theme } = usePrefs();
  const [st, setSt] = useState<flow.SetupState>(flow.initialState);
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const [pairing, setPairing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  const live = LIVE;
  const inviteToken = useSyncExternalStore(noSubscribe, () => INVITE, () => null);
  // Joining by invite is part of the state; the URL token only seeds it.
  const view: flow.SetupState = inviteToken && st.invite === null && !st.familyId ? { ...st, invite: inviteToken } : st;

  const [showEmail, setShowEmail] = useState(false);
  const oauth = useSyncExternalStore(noSubscribe, () => OAUTH, () => null);

  // Remove invite tokens and OAuth codes from the address bar right away (history, screenshots, shoulder surfing).
  useEffect(() => {
    // Keep the invite for this tab until it is accepted (reload, Google round trip, switching to e-mail sign-in).
    if (INVITE) { try { sessionStorage.setItem(INVITE_KEY, INVITE); } catch { /* private mode */ } }
    if (INVITE || OAUTH) history.replaceState(null, "", window.location.pathname);
  }, []);

  // Already signed in (e.g. "Familie ändern" from the app): skip the sign-in page and open the family directly.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || OAUTH || !live) return;
    resumed.current = true;
    void (async () => {
      const { data } = (await getSupabase()?.auth.getSession()) ?? { data: { session: null } };
      if (data.session) void run(b => afterSignIn(b));
    })();
  });

  // Show which account is signed in on the "create family" step, so nobody founds a second family by accident.
  const [account, setAccount] = useState<string | null>(null);
  useEffect(() => {
    if (st.step !== "familie" || st.familyId) return;
    let alive = true;
    void getBackend().whoAmI().then(e => { if (alive) setAccount(e); });
    return () => { alive = false; };
  }, [st.step, st.familyId]);
  const switchAccount = async () => {
    await getBackend().signOut();
    setAccount(null); setFailure(null);
    setSt(s => ({ ...s, step: "konto", signedIn: false }));
  };

  // Coming back from Google: finish the sign-in, then continue like any other sign-in.
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current || !oauth) return;
    handled.current = true;
    void Promise.resolve().then(() => {
      if ("error" in oauth) { setFailure(oauth.error); return; }
      void run(async b => { await b.completeGoogle(oauth.code); await afterSignIn(b); });
    });
  });

  const google = () => void run(async b => {
    if (view.invite) { try { sessionStorage.setItem(INVITE_KEY, view.invite); } catch { /* private mode: invite link must be reopened */ } }
    const r = await b.signInWithGoogle(`${window.location.origin}${process.env.NEXT_PUBLIC_ASSET_BASE ?? ""}/einrichten/`);
    if (r === "signed-in") await afterSignIn(b);
  });

  // Move focus to the new step's heading so screen readers announce it (not on first load).
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    heading.current?.focus();
  }, [st.step]);

  const go = (step: flow.Step) => { setTouched(false); setFailure(null); setPairing(null); setSt(s => ({ ...s, step })); };
  const problem = flow.blocker(view);

  /** Runs a backend action with a busy state; failures are shown next to the button, never swallowed. */
  async function run(action: (b: SetupBackend) => Promise<void>) {
    const b = getBackend();
    if (busy) return;
    setBusy(true); setFailure(null);
    try { await action(b); }
    catch (e) { setFailure(e instanceof SetupError ? e.message : "Das hat nicht geklappt. Bitte noch einmal versuchen."); }
    finally { setBusy(false); }
  }

  const EDIT = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("bearbeiten");

  async function afterSignIn(b: SetupBackend, justJoined = false) {
    const existing = await b.loadFamily();
    if (existing && INVITE && !justJoined) {
      // Signed in with an account that already has its own family: say so instead of silently ignoring the invite.
      try { sessionStorage.removeItem(INVITE_KEY); } catch { /* ignore */ }
      throw new SetupError(`Dieses Konto gehört schon zur Familie „${existing.familyName}“. Bitte mit einem anderen Konto anmelden, zum Beispiel über „Lieber mit E-Mail und Passwort“ → „Neu hier“.`);
    }
    if (existing && live && !EDIT) {
      // Signed in to an existing family: straight to the start page, no "… ist startklar" stop in between.
      window.location.replace("/command");
      return;
    }
    if (existing) {
      // Editing from "Familie" (or preview): show the family instead of creating a second one.
      setSt(s => ({ ...s, signedIn: true, familyId: existing.familyId, familyName: existing.familyName, myName: existing.myName, invite: null,
        myId: existing.myId, savedFamilyName: existing.familyName, savedMyName: existing.myName,
        children: existing.children.length ? existing.children.map((c, i) => ({ key: `db${i}`, name: c.name, id: c.id, savedName: c.name })) : s.children,
        step: "fertig" }));
      return;
    }
    setSt(s => ({ ...s, signedIn: true, step: "familie" }));
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (st.step === "konto" && !st.signedIn) {
      if (!flow.validEmail(st.email) || !flow.validPassword(password)) return;
      void run(async b => {
        if (st.accountMode === "neu") await b.signUp(st.email, password); else await b.signIn(st.email, password);
        setPassword(""); setTouched(false); await afterSignIn(b);
      });
      return;
    }
    if (problem) return;
    if (st.step === "familie" && view.invite) {
      const token = view.invite;
      void run(async b => {
        await b.acceptInvite(token, flow.cleanName(st.myName)!);
        try { sessionStorage.removeItem(INVITE_KEY); } catch { /* ignore */ }
        await afterSignIn(b, true); setSt(s => ({ ...s, step: "fertig" }));
      });
      return;
    }
    if (st.step === "familie") {
      const familyName = flow.cleanName(st.familyName)!, myName = flow.cleanName(st.myName)!;
      void run(async b => {
        if (!st.familyId) {
          await b.createFamily(familyName, myName);
          const created = await b.loadFamily();
          setSt(s => ({ ...s, familyId: created?.familyId ?? "preview-family", myId: created?.myId ?? "preview-me", savedFamilyName: familyName, savedMyName: myName }));
        } else {
          if (familyName !== st.savedFamilyName) await b.renameFamily(st.familyId, familyName);
          if (myName !== st.savedMyName && st.myId) await b.renamePerson(st.myId, myName);
          setSt(s => ({ ...s, savedFamilyName: familyName, savedMyName: myName }));
        }
        go("kinder");
      });
      return;
    }
    if (st.step === "kinder" && st.familyId) {
      const familyId = st.familyId;
      void run(async b => {
        for (const w of flow.pendingChildWrites(st)) {
          if (w.kind === "add") {
            const id = await b.addChild(familyId, w.name);
            setSt(s => ({ ...s, children: s.children.map(c => (c.key === w.key ? { ...c, id, savedName: w.name } : c)) }));
          } else {
            await b.renamePerson(w.id, w.name);
            setSt(s => ({ ...s, children: s.children.map(c => (c.key === w.key ? { ...c, savedName: w.name } : c)) }));
          }
        }
        go("partner");
      });
      return;
    }
    go(flow.next(st.step));
  };

  const shareInvite = () => void run(async b => {
    if (!st.familyId) return;
    const token = await b.createInvite(st.familyId);
    const url = b.mode === "live" ? inviteLink(window.location.origin, process.env.NEXT_PUBLIC_ASSET_BASE ?? "", token) : null;
    setLink(url);
    if (url && typeof navigator.share === "function") {
      try { await navigator.share({ title: "Einladung zu familyOS", text: `Komm in unseren Familienplaner ${flow.cleanName(st.familyName) ?? ""}`.trim(), url }); }
      catch { /* closed share sheet: the link stays visible below */ }
    }
    setSt(s => ({ ...s, inviteShared: true }));
  });

  const kids = flow.namedChildren(st);
  const family = flow.cleanName(st.familyName);
  const done = st.step === "fertig";
  // A freshly set-up family also goes straight to its start page (live only; the preview keeps the summary).
  useEffect(() => { if (done && live && !EDIT) window.location.replace("/command"); }, [done, live, EDIT]);
  const steps = flow.stepsFor(view);
  const num = done ? null : steps.indexOf(st.step) + 1;
  const count = steps.length - 1;

  return (
    <main className={styles.page} data-fo-role="parent" data-fo-theme={theme} id="inhalt">
      <a className="fo-skip" href="#setup-title">Zum Inhalt springen</a>
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <BrandLogo />
          <span className="fo-sr-only">familyOS, zur Startseite</span>
        </Link>
        <span>{live ? "Einrichtung" : "Einrichtung · Vorschau"}</span>
      </header>

      <div className={styles.panel}>
        <div className={styles.art} data-done={done}>
          <Scene time="dusk" active={!done} />
          <Scene time="night" active={done} />
          <div className={styles.caption} aria-live="polite">
            <span>{done ? "Alles bereit" : "Familienplaner"}</span>
            <strong>{family ?? "Eure Familie"}</strong>
            {kids.length > 0 && (
              <ul className={styles.crew} aria-label="Kinder">
                {kids.map((c, i) => <li key={c.key} data-tone={tone(i)}><i aria-hidden="true">{c.name[0]}</i>{c.name}</li>)}
              </ul>
            )}
          </div>
        </div>

        <section className={styles.content} aria-labelledby="setup-title">
          {num && (
            <div className={styles.progress}>
              <span>Schritt {num} von {count} · {flow.STEP_TITLE[st.step]}</span>
              <div role="progressbar" aria-label="Fortschritt der Einrichtung" aria-valuemin={1} aria-valuemax={count} aria-valuenow={num} aria-valuetext={`Schritt ${num} von ${count}`}>
                {Array.from({ length: count }, (_, i) => <i key={i} data-filled={i < num} />)}
              </div>
            </div>
          )}

          <form onSubmit={submit} noValidate>
            {st.step === "konto" && <>
              <Title innerRef={heading}>{view.invite ? "Du wurdest eingeladen" : "Willkommen bei familyOS"}</Title>
              <p>{view.invite ? "Melde dich mit deinem eigenen Konto an. Danach trägst du deinen Vornamen ein und bist sofort in eurer Familie." : "Melde dich mit deinem Google-Konto an. Ein neues Passwort brauchst du nicht."}</p>
              <button type="button" className={styles.google} onClick={google} disabled={busy} aria-busy={busy}>
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
                Mit Google anmelden
              </button>
              <button type="button" className={styles.quiet} aria-expanded={showEmail} aria-controls="email-login" onClick={() => { setFailure(null); setShowEmail(v => !v); }}>
                {showEmail ? "E-Mail-Anmeldung ausblenden" : "Lieber mit E-Mail und Passwort"}
              </button>
              {!view.invite && <p className={styles.note}>Gerät eines Kindes? <Link href="/verbinden">Mit Code verbinden</Link></p>}
              {view.invite && !showEmail && <p className={styles.note}>Google meldet „Zugriff blockiert“? Dann wähle „Lieber mit E-Mail und Passwort“ und „Neu hier“.</p>}
              {showEmail && <div id="email-login" className={styles.emailBox}>
              <div className={styles.segment} role="group" aria-label="Konto">
                <button type="button" aria-pressed={st.accountMode === "neu"} onClick={() => { setTouched(false); setFailure(null); setSt(s => ({ ...s, accountMode: "neu" })); }}>Neu hier</button>
                <button type="button" aria-pressed={st.accountMode === "login"} onClick={() => { setTouched(false); setFailure(null); setSt(s => ({ ...s, accountMode: "login" })); }}>Ich habe ein Konto</button>
              </div>
              <Field label="E-Mail-Adresse" error={touched && !flow.validEmail(st.email) ? "Bitte eine gültige E-Mail-Adresse eingeben." : null}>
                {p => <input {...p} type="email" name="username" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false}
                  value={st.email} onChange={e => setSt(s => ({ ...s, email: e.target.value }))} placeholder="name@example.com" />}
              </Field>
              <Field label="Passwort" hint={st.accountMode === "neu" ? `Mindestens ${flow.PASSWORD_MIN} Zeichen. Tipp: Nimm den Vorschlag deines iPhones.` : undefined}
                error={touched && !flow.validPassword(password) ? `Bitte ein Passwort mit mindestens ${flow.PASSWORD_MIN} Zeichen eingeben.` : null}>
                {p => <input {...p} type="password" name="password" autoComplete={st.accountMode === "neu" ? "new-password" : "current-password"}
                  minLength={flow.PASSWORD_MIN} maxLength={72} value={password} onChange={e => setPassword(e.target.value)} />}
              </Field>
              <Primary busy={busy}>{st.accountMode === "neu" ? "Konto anlegen" : "Anmelden"}</Primary>
              </div>}
            </>}

            {st.step === "familie" && view.invite && <>
              <Title innerRef={heading}>Wie heißt du?</Title>
              <p>Mit diesem Namen sehen dich die anderen in eurer Familie.</p>
              <Field label="Dein Vorname" error={touched && !flow.cleanName(st.myName) ? "Bitte deinen Vornamen eingeben (bis 60 Zeichen)." : null}>
                {p => <input {...p} maxLength={flow.NAME_MAX} autoComplete="given-name" value={st.myName} onChange={e => setSt(s => ({ ...s, myName: e.target.value }))} placeholder="z. B. Sam" />}
              </Field>
              <Primary busy={busy}>Familie beitreten</Primary>
            </>}

            {st.step === "familie" && !view.invite && <>
              <Title innerRef={heading}>Wie heißt eure Familie?</Title>
              <p>Gib eurem gemeinsamen Kalender einen Namen und trag deinen Vornamen ein.</p>
              {!st.familyId && account && <div className={styles.accountNote} role="note">
                <p>Angemeldet als <strong>{account}</strong>.</p>
                <p>Habt ihr familyOS schon eingerichtet? Dann gehört eure Familie zu einem anderen Konto. Melde dich mit dem Konto an, mit dem du sie angelegt hast, statt hier eine zweite Familie zu gründen.</p>
                <button type="button" className={styles.quiet} onClick={() => void switchAccount()}>Mit anderem Konto anmelden</button>
              </div>}
              <Field label="Familienname" error={touched && !family ? "Bitte einen Familiennamen eingeben (bis 60 Zeichen)." : null}>
                {p => <input {...p} maxLength={flow.NAME_MAX} value={st.familyName} onChange={e => setSt(s => ({ ...s, familyName: e.target.value }))} placeholder="z. B. Familie Sommer" />}
              </Field>
              <Field label="Dein Vorname" error={touched && !flow.cleanName(st.myName) ? "Bitte deinen Vornamen eingeben (bis 60 Zeichen)." : null}>
                {p => <input {...p} maxLength={flow.NAME_MAX} autoComplete="given-name" value={st.myName} onChange={e => setSt(s => ({ ...s, myName: e.target.value }))} placeholder="z. B. Alex" />}
              </Field>
              <Primary busy={busy}>Weiter</Primary>
            </>}

            {st.step === "kinder" && <>
              <Title innerRef={heading}>Wer gehört zu euch?</Title>
              <p>Trag die Vornamen eurer Kinder ein. Schule und Klasse könnt ihr später ergänzen.</p>
              <ul className={styles.rows}>
                {st.children.map((c, i) => (
                  <li key={c.key}>
                    <Field label={`Kind ${i + 1}`} error={null}>
                      {p => <input {...p} maxLength={flow.NAME_MAX} autoComplete="off" value={c.name} onChange={e => setSt(s => flow.renameChild(s, c.key, e.target.value))} placeholder="Vorname" />}
                    </Field>
                    {st.children.length > 1 && !c.id && (
                      <button type="button" className={styles.icon} onClick={() => setSt(s => flow.removeChild(s, c.key))} aria-label={`${c.name.trim() || `Kind ${i + 1}`} entfernen`}><X size={18} aria-hidden="true" /></button>
                    )}
                  </li>
                ))}
              </ul>
              {st.children.length < flow.MAX_CHILDREN && (
                <button type="button" className={styles.secondary} onClick={() => setSt(flow.addChild)}><Plus size={18} aria-hidden="true" />Weiteres Kind</button>
              )}
              {touched && problem && <p className={styles.error} role="alert">{problem}</p>}
              <Primary busy={busy}>Weiter</Primary>
            </>}

            {st.step === "partner" && <>
              <Title innerRef={heading}>Gemeinsam planen</Title>
              <p>Schick deinem Partner oder deiner Partnerin eine Einladung. Wer sie annimmt, meldet sich mit der eigenen E-Mail-Adresse an und sieht sofort eure Familie. Der Link gilt 7 Tage und nur einmal.</p>
              <button type="button" className={styles.secondary} aria-pressed={st.inviteShared} disabled={busy} onClick={shareInvite}>
                {st.inviteShared ? <><Check size={18} aria-hidden="true" />Neue Einladung teilen</> : <><Share2 size={18} aria-hidden="true" />Einladung teilen</>}
              </button>
              {st.inviteShared && !link && <p className={styles.note} role="status">In der Vorschau wird kein Link erzeugt. In der App öffnet sich hier das Teilen-Menü deines iPhones.</p>}
              {link && (
                <div className={styles.field}>
                  <label htmlFor="invite-link">Einladungslink (7 Tage gültig, nur einmal nutzbar)</label>
                  <div className={styles.copy}>
                    <input id="invite-link" readOnly value={link} onFocus={e => e.currentTarget.select()} />
                    <button type="button" className={styles.icon} aria-label="Link kopieren" onClick={() => void navigator.clipboard?.writeText(link)}><Copy size={18} aria-hidden="true" /></button>
                  </div>
                </div>
              )}
              <Primary busy={busy}>{st.inviteShared ? "Weiter" : "Später einladen"}</Primary>
            </>}

            {st.step === "geraete" && <>
              <Title innerRef={heading}>Geräte der Kinder verbinden</Title>
              <p>Öffne familyOS auf dem Gerät des Kindes und scanne den Code mit der Kamera. Danach wählt das Kind eine 4-stellige PIN. Eine eigene E-Mail-Adresse braucht es nicht.</p>
              {live ? <p className={styles.note} role="status">Das Verbinden der Kindergeräte schalten wir im nächsten Schritt frei. Du findest es dann unter „Familie“.</p> :
              <ul className={styles.devices}>
                {kids.map((c, i) => {
                  const paired = st.pairedChildKeys.includes(c.key);
                  return (
                    <li key={c.key} data-tone={tone(i)}>
                      <span className={styles.who}><i aria-hidden="true">{c.name[0]}</i><span><strong>{c.name}</strong><small>{paired ? "Gerät verbunden" : "Noch kein Gerät"}</small></span></span>
                      {paired ? <Check size={20} aria-label="verbunden" /> :
                        <button type="button" className={styles.secondary} aria-expanded={pairing === c.key} onClick={() => setPairing(pairing === c.key ? null : c.key)}><Smartphone size={18} aria-hidden="true" />Verbinden</button>}
                      {pairing === c.key && (
                        <div className={styles.qr}>
                          <div className={styles.qrBox} role="img" aria-label="Platzhalter für den QR-Code"><QrCode size={56} aria-hidden="true" /><span>Hier erscheint der QR-Code</span></div>
                          <p>Der Code gilt 10 Minuten und nur für {c.name}. In der Vorschau wird kein echter Code erzeugt.</p>
                          <button type="button" className={styles.secondary} onClick={() => { setPairing(null); setSt(s => ({ ...s, pairedChildKeys: [...s.pairedChildKeys, c.key] })); }}>Verbindung simulieren</button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>}
              <Primary busy={busy}>{st.pairedChildKeys.length ? "Weiter" : "Später verbinden"}</Primary>
            </>}

            {done && <>
              <Title innerRef={heading}>{family} ist startklar</Title>
              <p role="status">So sieht eure Familie in familyOS aus. Alles lässt sich später unter „Familie“ ändern.</p>
              <dl className={styles.summary}>
                <Row label="Familie" value={family ?? ""} onEdit={() => go("familie")} />
                <Row label="Du" value={st.email.trim() ? `${flow.cleanName(st.myName) ?? ""} (${st.email.trim()})` : flow.cleanName(st.myName) ?? ""} onEdit={() => go("familie")} />
                <Row label="Kinder" value={kids.map(k => k.name).join(", ") || "Noch keine"} onEdit={() => go("kinder")} />
                <Row label="Partner" value={st.inviteShared ? "Einladung geteilt" : "Noch nicht eingeladen"} onEdit={() => go("partner")} />
                {!live && <Row label="Kindergeräte" value={`${st.pairedChildKeys.length} von ${kids.length} verbunden`} onEdit={() => go("geraete")} />}
              </dl>
              <Link href="/command" className={styles.primary}>Zur Familienübersicht<ArrowRight size={18} aria-hidden="true" /></Link>
            </>}
            {failure && <p className={styles.error} role="alert">{failure}</p>}
          </form>

          {st.step !== "konto" && !done && (
            <button type="button" className={styles.back} onClick={() => go(flow.prev(st.step))}><ArrowLeft size={16} aria-hidden="true" />Zurück</button>
          )}
          {!live && <small className={styles.footnote}>Vorschau: Es wird nichts gespeichert. Jede E-Mail-Adresse und jedes Passwort ab 8 Zeichen funktioniert.</small>}
        </section>
      </div>
    </main>
  );
}

function Scene({ time, active }: { time: "dusk" | "night"; active: boolean }) {
  return (
    <picture className={styles.scene} data-active={active}>
      <source media="(max-width: 720px)" type="image/avif" srcSet={artUrl(`observatory-${time}-mobile.avif`)} />
      <source media="(max-width: 720px)" type="image/webp" srcSet={artUrl(`observatory-${time}-mobile.webp`)} />
      <source type="image/avif" srcSet={artUrl(`observatory-${time}-wide.avif`)} />
      <img src={artUrl(`observatory-${time}-wide.webp`)} alt="" width={1440} height={960} loading={time === "dusk" ? "eager" : "lazy"} decoding="async" />
    </picture>
  );
}

function Title({ children, innerRef }: { children: ReactNode; innerRef: React.Ref<HTMLHeadingElement> }) {
  return <h1 id="setup-title" ref={innerRef} tabIndex={-1}>{children}</h1>;
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error: string | null; children: (p: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId();
  const described = [hint ? `${id}-hint` : "", error ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      {children({ id, "aria-invalid": !!error, "aria-describedby": described })}
      {hint && <span id={`${id}-hint`} className={styles.hint}>{hint}</span>}
      {error && <span id={`${id}-err`} className={styles.error} role="alert">{error}</span>}
    </div>
  );
}

function Primary({ children, busy }: { children: ReactNode; busy: boolean }) {
  return (
    <button type="submit" className={styles.primary} disabled={busy} aria-busy={busy}>
      {children}{busy ? <Loader2 size={18} className={styles.spin} aria-label="Bitte warten" /> : <ArrowRight size={18} aria-hidden="true" />}
    </button>
  );
}

function Row({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) {
  return (
    <div className={styles.row}>
      <dt>{label}</dt><dd>{value}</dd>
      <button type="button" className={styles.edit} onClick={onEdit} aria-label={`${label} ändern`}>Ändern</button>
    </div>
  );
}
