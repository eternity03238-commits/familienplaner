"use client";
/**
 * Farben im Familien-Takt (0024): each person picks one of the four shapes of the icon; a colour someone else in the
 * family already has is shown as taken (the database refuses it too). Display only, never a permission.
 */
import { useId, useState } from "react";
import { saveTaktColor, useTaktColors } from "../../lib/live/look-client.ts";
import { TAKT_COLORS, type PersonColor } from "../../lib/live/takt.ts";
import { announceChange } from "../../lib/live/entries.ts";
import { taktLayerUrl } from "../../lib/art/paths.ts";
import type { LiveFamily } from "../../lib/live/session.ts";

export const COLOR_NAME: Record<PersonColor, string> = { violet: "Violett", tangerine: "Mandarine", coral: "Koralle", lilac: "Flieder" };

/** One person's picker. `editable` = the signed-in person may change it (self, or a parent for a child). */
export function TaktColorPicker({ family, personId, editable, onPicked }: { family: LiveFamily; personId: string; editable: boolean; onPicked?: (c: PersonColor) => void }) {
  const uid = useId();
  const { colors, chosen } = useTaktColors(family.members);
  const [msg, setMsg] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const owner = (c: PersonColor) => family.members.find(m => m.personId !== personId && chosen[m.personId] === c);
  const pick = (c: PersonColor) => {
    setBusy(true); setMsg(null);
    void saveTaktColor(personId, c).then(r => {
      setBusy(false);
      if (r === "ok") { announceChange(); onPicked?.(c); }
      else setMsg(r === "taken" ? "Diese Farbe hat schon jemand in eurer Familie." : "Konnte nicht gespeichert werden.");
    });
  };
  const person = family.members.find(m => m.personId === personId);
  return (
    <fieldset className="fo-takt-colors" disabled={!editable || busy}>
      <legend id={`${uid}-l`}>{person?.isMe ? "Deine Farbe" : person?.name}</legend>
      <div className="fo-takt-colors__row">
        {TAKT_COLORS.map(c => {
          const taken = owner(c);
          return (
            <label key={c} data-taken={!!taken}>
              <input type="radio" name={`${uid}-c`} checked={colors[personId] === c} disabled={!!taken} onChange={() => pick(c)} />
              {/* eslint-disable-next-line @next/next/no-img-element -- small layer of the original icon */}
              <img src={taktLayerUrl(c)} alt="" width={44} height={44} />
              <span>{COLOR_NAME[c]}</span>
              <small>{taken ? `hat ${taken.isMe ? "du" : taken.name}` : chosen[personId] === c ? "gewählt" : colors[personId] === c ? "automatisch" : "frei"}</small>
            </label>
          );
        })}
      </div>
      {msg && <p className="fo-status fo-status--warning" role="alert">{msg}</p>}
    </fieldset>
  );
}

/** Parents: everyone in one place – own colour and the children's; the partner's is shown, set by the partner. */
export function FamilyTaktColors({ family }: { family: LiveFamily }) {
  const me = family.members.find(m => m.isMe);
  const mayEdit = (id: string) => id === me?.personId || family.members.some(m => m.personId === id && m.role === "child");
  return (
    <div className="fo-takt-colors__all">
      <p className="fo-live-small">Jede Form im Familien-Takt gehört einer Person. Eine Farbe gibt es pro Familie nur einmal.</p>
      {family.members.map(m => <TaktColorPicker key={m.personId} family={family} personId={m.personId} editable={mayEdit(m.personId)} />)}
    </div>
  );
}
