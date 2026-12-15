"use client";
/**
 * Sterne und Wunschziele (Familien-Takt, Stufe 1). Child card: own stars, goals with progress, redeem, propose a
 * wish. Parent admin: stars per child, goals, wishes to decide, redemptions to confirm, new goal.
 * Copy praises effort, never compares children, never takes anything away (docs/sprint2/GAMIFICATION.md).
 */
import { useId, useState, type FormEvent } from "react";
import { Gift } from "lucide-react";
import { rewardArtUrl, type RewardArt } from "../../lib/art/paths.ts";
import { badgesFor, goalArt, type BadgeTask } from "../../lib/live/badges.ts";
import { announceChange } from "../../lib/live/entries.ts";
import { closeGoal, createGoal, decideWish, proposeWish, redeemGoal, unit, useGoals, useStars, type Goal } from "../../lib/live/rewards-client.ts";
import type { LiveFamily } from "../../lib/live/session.ts";

function Progress({ g }: { g: Goal }) {
  const p = g.target ? Math.min(100, Math.round((g.progress / g.target) * 100)) : 0;
  return (
    <div className="fo-goal__bar" role="img" aria-label={`${Math.min(g.progress, g.target ?? 0)} von ${g.target} ${unit(g)}`}>
      <span style={{ inlineSize: `${p}%` }} />
    </div>
  );
}

/** Decorative 3D picture (the text next to it carries the meaning). */
export function RewardPic({ art, size = 48, big = false }: { art: RewardArt; size?: number; big?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element -- small decorative WebP (≤ 30 KB)
  return <img className="fo-reward-pic" src={rewardArtUrl(art, big ? 480 : 192)} width={size} height={size} alt="" aria-hidden="true" loading="lazy" decoding="async" />;
}

/** Star count chip for the child's greeting. */
export function KidStarChip({ me }: { me: string }) {
  const stars = useStars(me);
  return <span className="fo-kid-stars" aria-label={`${stars?.total ?? 0} Sterne`}><RewardPic art={stars?.total ? "star" : "star-empty"} size={30} />{stars?.total ?? 0}</span>;
}

/** The first active wish goal, big, on top of the child's start page (Entwurf D). */
export function KidGoalHero() {
  const { goals } = useGoals();
  const g = (goals ?? []).find(x => ["active", "redeem_requested"].includes(x.status));
  if (!g) return null;
  const reached = g.target !== null && g.progress >= g.target;
  const p = g.target ? Math.min(100, Math.round((g.progress / g.target) * 100)) : 0;
  return (
    <a className="fo-goal-hero" href="#kid-rewards">
      <RewardPic art={goalArt(g.title, !g.child_person_id, reached)} size={84} big={reached} />
      <span className="fo-goal-hero__body">
        <small>{g.child_person_id ? "Mein Wunschziel" : "Unser Familienziel"}</small>
        <strong>{g.title}</strong>
        <span className="fo-goal-hero__bar" role="img" aria-label={`${Math.min(g.progress, g.target ?? 0)} von ${g.target} ${unit(g)}`}><span style={{ inlineSize: `${p}%` }} /></span>
        <small>{g.status === "redeem_requested" ? "Wartet auf Mama oder Papa" : reached ? "Geschafft – du kannst es einlösen!" : `noch ${Math.max(0, (g.target ?? 0) - g.progress)} ${unit(g)}`}</small>
      </span>
    </a>
  );
}

export function KidRewards({ me, tasks = [] }: { me: string; tasks?: BadgeTask[] }) {
  const uid = useId();
  const stars = useStars(me);
  const { goals } = useGoals();
  const [wish, setWish] = useState(""), [msg, setMsg] = useState<string | null>(null), [busy, setBusy] = useState(false);
  if (!goals) return null;
  const active = goals.filter(g => ["active", "redeem_requested"].includes(g.status));
  const wishes = goals.filter(g => g.status === "proposed");
  const run = async (p: Promise<{ ok: boolean; message?: string }>, ok: string) => { setBusy(true); const r = await p; setBusy(false); setMsg(r.ok ? ok : r.message ?? null); if (r.ok) announceChange(); };
  const propose = (e: FormEvent) => { e.preventDefault(); if (wish.trim()) void run(proposeWish(wish.trim()), "Dein Wunsch ist bei Mama und Papa.").then(() => setWish("")); };
  return (
    <section className="fo-kid-plan fo-rewards" id="kid-rewards" aria-labelledby={`${uid}-h`}>
      <p className="fo-kid-plan__head" id={`${uid}-h`}><RewardPic art={stars?.total ? "star" : "star-empty"} size={32} /><strong>Meine Sterne</strong><span className="fo-rewards__count">{stars?.total ?? 0}</span></p>
      {stars && stars.week > 0 && <p className="fo-live-small">Diese Woche {stars.week} Sterne – du bleibst dran.</p>}
      {active.map(g => {
        const reached = g.target !== null && g.progress >= g.target;
        return (
          <div key={g.id} className="fo-goal fo-goal--pic" data-reached={reached}>
            <RewardPic art={goalArt(g.title, !g.child_person_id, reached)} size={reached ? 96 : 64} big={reached} />
            <div className="fo-goal__body">
              <p className="fo-goal__title"><strong>{g.title}</strong>{!g.child_person_id && <small>für die ganze Familie</small>}</p>
              <Progress g={g} />
              <p className="fo-live-small">{g.status === "redeem_requested" ? "Wartet auf Mama oder Papa." : reached ? "Geschafft! Du kannst es einlösen." : `Noch ${Math.max(0, (g.target ?? 0) - g.progress)} ${unit(g)} – ${g.progress} von ${g.target}`}</p>
              {g.status === "active" && reached && <button type="button" className="fo-button fo-button--primary" disabled={busy} onClick={() => void run(redeemGoal(g.id), "Super! Mama und Papa wissen Bescheid.")}>Einlösen</button>}
            </div>
          </div>
        );
      })}
      <h3 className="fo-rewards__sub">Meine Abzeichen</h3>
      <ul className="fo-badges">
        {badgesFor(tasks).map(b => (
          <li key={b.id} data-earned={b.earned}>
            <RewardPic art={b.art} size={64} />
            <strong>{b.title}</strong>
            <small>{b.earned ? "Geschafft ✓" : b.how}</small>
          </li>
        ))}
      </ul>
      {wishes.length > 0 && <p className="fo-live-small">Deine Wünsche: {wishes.map(w => w.title).join(", ")} – Mama und Papa entscheiden.</p>}
      <form className="fo-goal__wish" onSubmit={propose}>
        <label htmlFor={`${uid}-w`}>Ich wünsche mir …</label>
        <div><input id={`${uid}-w`} value={wish} maxLength={80} placeholder="z. B. Zoo-Besuch" onChange={e => setWish(e.target.value)} />
          <button type="submit" className="fo-button fo-button--secondary" disabled={busy || !wish.trim()}>Vorschlagen</button></div>
      </form>
      {msg && <p className="fo-status fo-status--success" role="status">{msg}</p>}
    </section>
  );
}

/** Parents: the whole reward area (Familie → Belohnungen). */
export function RewardsAdmin({ family }: { family: LiveFamily }) {
  const uid = useId();
  const kids = family.members.filter(m => m.role === "child");
  const { goals } = useGoals();
  const [forId, setForId] = useState<string>("family"), [title, setTitle] = useState(""), [kind, setKind] = useState<Goal["kind"]>("stars"), [target, setTarget] = useState(30);
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const name = (id: string | null) => (id ? kids.find(k => k.personId === id)?.name ?? "" : "Familie");
  const run = async (p: Promise<{ ok: boolean; message?: string }>, ok: string) => { setBusy(true); const r = await p; setBusy(false); setMsg(r.ok ? ok : r.message ?? null); if (r.ok) announceChange(); };
  const add = (e: FormEvent) => { e.preventDefault(); if (title.trim()) void run(createGoal(forId === "family" ? null : forId, title.trim(), kind, target), "Ziel angelegt.").then(() => setTitle("")); };
  const list = goals ?? [];
  return (
    <section aria-labelledby={`${uid}-h`} id="belohnungen">
      <h2 id={`${uid}-h`} className="fo-sr-only">Belohnungen</h2>
      <p className="fo-live-small">Sterne gibt es fürs Erledigen (Lernplan- und Projektschritte zählen doppelt, „schon vorher erledigt“ +1). Ziele zählen ab ihrem Start – beim Einlösen wird nichts abgezogen.</p>
      <ul className="fo-rewards__kids">{kids.map(k => <KidStars key={k.personId} id={k.personId} name={k.name} />)}</ul>
      {list.filter(g => g.status === "redeem_requested").map(g => (
        <div key={g.id} className="fo-goal fo-goal--ask"><p className="fo-goal__title"><RewardPic art="goal-reached" size={40} /><strong>{name(g.child_person_id)} möchte „{g.title}“ einlösen</strong></p>
          <button type="button" className="fo-button fo-button--primary" disabled={busy} onClick={() => void run(closeGoal(g.id, true), "Als eingelöst markiert.")}>Eingelöst ✓</button></div>
      ))}
      {list.filter(g => g.status === "proposed").map(g => (
        <div key={g.id} className="fo-goal fo-goal--ask">
          <p className="fo-goal__title"><RewardPic art={goalArt(g.title, false, false)} size={40} /><strong>Wunsch von {name(g.child_person_id)}: „{g.title}“</strong></p>
          <div className="fo-goal__decide">
            <label htmlFor={`${uid}-${g.id}`}>Sterne bis dahin</label>
            <input id={`${uid}-${g.id}`} type="number" min={1} max={1000} value={targets[g.id] ?? 30} onChange={e => setTargets(t => ({ ...t, [g.id]: Number(e.target.value) }))} />
            <button type="button" className="fo-button fo-button--primary" disabled={busy} onClick={() => void run(decideWish(g.id, true, "stars", targets[g.id] ?? 30), "Wunsch ist jetzt ein Ziel.")}>Annehmen</button>
            <button type="button" className="fo-button fo-button--quiet" disabled={busy} onClick={() => void run(decideWish(g.id, false), "Wunsch abgelehnt.")}>Lieber nicht</button>
          </div>
        </div>
      ))}
      {list.filter(g => g.status === "active").map(g => (
        <div key={g.id} className="fo-goal">
          <p className="fo-goal__title"><RewardPic art={goalArt(g.title, !g.child_person_id, g.target !== null && g.progress >= g.target)} size={40} /><strong>{g.title}</strong><small>{name(g.child_person_id)}</small></p>
          <Progress g={g} />
          <p className="fo-live-small">{g.progress} von {g.target} {unit(g)} <button type="button" className="fo-live-link" disabled={busy} onClick={() => void run(closeGoal(g.id, false), "Ziel beendet.")}>Beenden</button></p>
        </div>
      ))}
      <form className="fo-goal__new" onSubmit={add} aria-label="Neues Ziel">
        <label htmlFor={`${uid}-t`}>Neues Ziel</label>
        <input id={`${uid}-t`} value={title} maxLength={80} placeholder="z. B. Kinoabend" onChange={e => setTitle(e.target.value)} />
        <div className="fo-live-segment" role="group" aria-label="Für wen">
          <label><input type="radio" name={`${uid}-for`} checked={forId === "family"} onChange={() => setForId("family")} /><span>Familie</span></label>
          {kids.map(k => <label key={k.personId}><input type="radio" name={`${uid}-for`} checked={forId === k.personId} onChange={() => setForId(k.personId)} /><span>{k.name}</span></label>)}
        </div>
        <div className="fo-goal__decide">
          <input aria-label="Ziel-Wert" type="number" min={1} max={1000} value={target} onChange={e => setTarget(Number(e.target.value))} />
          <select aria-label="Einheit" value={kind} onChange={e => setKind(e.target.value as Goal["kind"])}><option value="stars">Sterne</option><option value="takt_days">Takt-Tage</option></select>
          <button type="submit" className="fo-button fo-button--primary" disabled={busy || !title.trim()}>Anlegen</button>
        </div>
      </form>
      {msg && <p className="fo-status fo-status--success" role="status">{msg}</p>}
    </section>
  );
}

function KidStars({ id, name }: { id: string; name: string }) {
  const s = useStars(id);
  return <li><RewardPic art="star" size={24} /><strong>{name}</strong><span>{s ? `${s.total} Sterne · diese Woche ${s.week}` : "–"}</span></li>;
}

/** Small home hint for parents when a child wants to redeem or has a wish. */
export function RewardsNudge() {
  const { goals } = useGoals();
  const asks = (goals ?? []).filter(g => g.status === "redeem_requested" || g.status === "proposed");
  if (!asks.length) return null;
  return <a className="fo-tile fo-tile--wide fo-rewards__nudge" href="/command/profil#g-belohnungen"><span className="fo-tile__label"><Gift size={16} aria-hidden="true" />Braucht dich</span>
    <RewardPic art={asks.some(g => g.status === "redeem_requested") ? "goal-reached" : "goal-wish"} size={56} /><span className="fo-tile__title">{asks.length === 1 ? (asks[0].status === "proposed" ? `Neuer Wunsch: „${asks[0].title}“` : `„${asks[0].title}“ einlösen`) : `${asks.length} Wünsche und Einlösungen`}</span></a>;
}
