"use client";
/**
 * "Nicht Friedrich? Als Elternteil anmelden": signs this browser out of the child's device access (locally only)
 * and opens the parents' sign-in. The child needs a new ticket on this device afterwards; nothing is deleted.
 */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { forgetPin } from "../../lib/live/pin.ts";
import { getSupabase } from "../../lib/supabase/browser.ts";

export function SwitchToParent({ childName }: { childName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!window.confirm(`Dieses Gerät wird von ${childName}s Zugang abgemeldet. Damit ${childName} es wieder nutzen kann, braucht es danach ein neues Ticket. Weiter?`)) return;
    setBusy(true);
    await getSupabase()?.auth.signOut({ scope: "local" }).catch(() => {});
    forgetPin();
    router.replace("/einrichten");
  };
  return (
    <button type="button" className="fo-button fo-button--quiet fo-switch-parent" disabled={busy} onClick={() => void go()}>
      Nicht {childName}? Als Elternteil anmelden
    </button>
  );
}
