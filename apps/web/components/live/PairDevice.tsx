"use client";
/**
 * /verbinden on a child's device: welcome → connect (server redeems the one-time code) → choose a PIN → own day.
 * The code arrives in the URL fragment and is removed from the address bar immediately.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { SceneHero } from "../art/SceneHero.tsx";
import { deviceLabelGuess, normaliseTypedCode, readPairingCode, redeemOnThisDevice } from "../../lib/live/pairing-client.ts";
import { setPin } from "../../lib/live/pin.ts";
import { LIVE } from "../../lib/live/session.ts";
import { PinPad } from "./PinPad.tsx";

const CODE = typeof window === "undefined" ? null : readPairingCode(window.location.hash);
const noSubscribe = () => () => {};
type Step = "welcome" | "busy" | "pin" | "pin2" | "done";

export function PairDevice() {
  const fromLink = useSyncExternalStore(noSubscribe, () => CODE, () => null);
  const [typed, setTyped] = useState("");
  const code = fromLink ?? normaliseTypedCode(typed);
  const router = useRouter();
  const [step, setStep] = useState<Step>("welcome");
  const [name, setName] = useState("");
  const [first, setFirst] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (CODE) history.replaceState(null, "", window.location.pathname); }, []);

  const connect = async () => {
    if (!code) return;
    setStep("busy"); setError(null);
    const r = await redeemOnThisDevice(code, deviceLabelGuess());
    if (!r.ok) { setError(r.message); setStep("welcome"); return; }
    setName(r.childName); setStep("pin");
  };
  const onFirst = useCallback((pin: string) => { setFirst(pin); setError(null); setStep("pin2"); }, []);
  const onSecond = useCallback((pin: string) => {
    if (pin !== first) { setError("Die PINs sind nicht gleich. Bitte noch einmal."); setStep("pin"); return; }
    void setPin(pin).then(() => { setStep("done"); setTimeout(() => router.push("/explore"), 1600); });
  }, [first, router]);

  return (
    <main className="fo-pair" data-fo-role="child" id="inhalt">
      <a className="fo-skip" href="#pair-card">Zum Inhalt springen</a>
      <section className="fo-hero fo-hero--night fo-art-enabled fo-pair__hero" aria-labelledby="pair-title">
        <SceneHero scene="observatory" time={step === "done" ? "night" : "dusk"} eager toggleable />
        <div className="fo-pair__card" id="pair-card" tabIndex={-1}>
          {!LIVE ? (
            <><h1 id="pair-title">Verbinden</h1><p>In der Vorschau können keine Geräte verbunden werden.</p></>
          ) : !code && step === "welcome" ? (
            <form className="fo-pair__typed" onSubmit={e => { e.preventDefault(); }}>
              <h1 id="pair-title">Code eingeben</h1>
              <p>Mama oder Papa öffnen in ihrer App Familie → Geräte der Kinder → Gerät verbinden. Dort steht ein Code wie <strong>K7P4-M2QX</strong>.</p>
              <label htmlFor="pair-code">Code</label>
              <input id="pair-code" value={typed} autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} maxLength={11}
                inputMode="text" placeholder="XXXX-XXXX" onChange={e => setTyped(e.target.value)} />
              {typed.replace(/[^0-9a-z]/gi, "").length >= 8 && !normaliseTypedCode(typed) && <p className="fo-pin__error" role="alert">Dieser Code passt nicht. Bitte genau abtippen.</p>}
            </form>
          ) : step === "welcome" || step === "busy" ? (
            <>
              <h1 id="pair-title">Willkommen an Bord!</h1>
              <p>Dieses Gerät wird jetzt mit eurer Familie verbunden. Danach siehst du hier deinen Tag und deine Missionen.</p>
              {error && <p className="fo-pin__error" role="alert">{error}</p>}
              <button type="button" className="fo-button fo-button--primary fo-pair__go" onClick={() => void connect()} disabled={step === "busy"} aria-busy={step === "busy"}>
                {step === "busy" ? "Verbinde …" : "Gerät verbinden"}
              </button>
              {!fromLink && step === "welcome" && <button type="button" className="fo-button fo-button--quiet" onClick={() => { setTyped(""); setError(null); }}>Anderen Code eingeben</button>}
            </>
          ) : step === "pin" ? (
            <PinPad title={`Hallo ${name}!`} hint="Wähle eine geheime PIN aus 4 Ziffern. Damit öffnest du familyOS auf diesem Gerät." error={error} onComplete={onFirst} />
          ) : step === "pin2" ? (
            <PinPad title="Noch einmal" hint="Gib deine PIN zur Sicherheit noch einmal ein." onComplete={onSecond} />
          ) : (
            <div className="fo-pair__done" role="status"><h1 id="pair-title">Kuppel offen, {name}!</h1><p>Dein Tag wird geladen …</p></div>
          )}
        </div>
      </section>
    </main>
  );
}
