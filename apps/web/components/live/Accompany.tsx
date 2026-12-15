"use client";
/**
 * Page for accompanying adults (Patchwork, migration 0017): accept a share link with the own Google account,
 * then see the shared children's homework, learning plans and projects. No family membership, nothing else.
 */
import { useEffect, useState } from "react";
import { CheckCircle2, Circle } from "lucide-react";
import { setupBackend, readOAuthReturn } from "../../lib/setup/backend.ts";
import { acceptShare, mySharedChildren, readShareToken, type Share } from "../../lib/live/share-client.ts";
import { announceChange, setTaskDone, useTasks } from "../../lib/live/entries.ts";
import { planKidDay, studyPlans } from "../../lib/live/kid-plan.ts";
import { childProjects } from "../../lib/live/projects.ts";
import { berlinDate, dayLabel } from "../../lib/live/google-client.ts";
import { ActionButton, SectionHeading } from "../ui.tsx";
import { Skeleton } from "../EmptyState.tsx";

const KEY = "familyos.share.pending";
type Phase = { kind: "loading" } | { kind: "signin"; error?: string } | { kind: "accept"; token: string; error?: string } | { kind: "list"; children: Share[] };

export function Accompany() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [name, setName] = useState("");
  useEffect(() => {
    void (async () => {
      const b = setupBackend();
      const fromHash = readShareToken(window.location.hash);
      if (fromHash) { try { sessionStorage.setItem(KEY, fromHash); } catch { /* ignore */ } history.replaceState(null, "", window.location.pathname); }
      const ret = readOAuthReturn(window.location.search);
      if (ret && "code" in ret) { await b.completeGoogle(ret.code).catch(() => undefined); history.replaceState(null, "", window.location.pathname); }
      const token = (() => { try { return sessionStorage.getItem(KEY); } catch { return null; } })();
      if (!(await b.whoAmI())) { setPhase({ kind: "signin", error: ret && "error" in ret ? ret.error : undefined }); return; }
      if (token) { setPhase({ kind: "accept", token }); return; }
      setPhase({ kind: "list", children: await mySharedChildren() });
    })();
  }, []);
  const accept = async (token: string) => {
    const r = await acceptShare(token, name.trim() || null);
    if (!r.ok) { setPhase({ kind: "accept", token, error: r.message }); return; }
    try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
    setPhase({ kind: "list", children: await mySharedChildren() });
  };
  return (
    <main className="fo-live fo-accompany">
      <header className="fo-viewhead"><h1>Kind begleiten</h1><p>Mit familyOS siehst du, was für das Kind ansteht – nur das, was die Eltern freigegeben haben.</p></header>
      {phase.kind === "loading" && <Skeleton lines={2} label="Wird geladen" />}
      {phase.kind === "signin" && <>
        <p>Melde dich mit deinem eigenen Google-Konto an.</p>
        {phase.error && <p className="fo-status fo-status--warning" role="alert">{phase.error}</p>}
        <ActionButton onClick={() => void setupBackend().signInWithGoogle(`${window.location.origin}/begleiten/`).catch(e => setPhase({ kind: "signin", error: String((e as Error).message) }))}>Mit Google anmelden</ActionButton>
      </>}
      {phase.kind === "accept" && <>
        <label htmlFor="acc-name">Wie sollen dich die Eltern sehen? (Name)</label>
        <input id="acc-name" value={name} maxLength={60} placeholder="z. B. Papa Tom" onChange={e => setName(e.target.value)} />
        {phase.error && <p className="fo-status fo-status--warning" role="alert">{phase.error}</p>}
        <ActionButton onClick={() => void accept(phase.token)}>Einladung annehmen</ActionButton>
      </>}
      {phase.kind === "list" && (phase.children.length
        ? phase.children.map(c => <ChildBlock key={c.personId} child={c} />)
        : <p>Dir ist gerade kein Kind freigegeben. Bitte die Eltern um einen neuen Einladungslink.</p>)}
    </main>
  );
}

function ChildBlock({ child }: { child: Share }) {
  const { loading, tasks } = useTasks();
  const day = berlinDate(new Date());
  const mine = tasks.filter(t => t.childId === child.personId);
  const plan = planKidDay(mine, day), exams = studyPlans(mine, day), proj = childProjects(mine, day).planned;
  const soon = mine.filter(t => !t.done && !t.planEventId && !t.parentTaskId && t.dueOn !== null && t.dueOn > day).slice(0, 8);
  return (
    <section aria-labelledby={`acc-${child.personId}`}>
      <SectionHeading id={`acc-${child.personId}`} title={child.name} />
      <p className="fo-live-small">{child.canWrite ? "Du kannst abhaken." : "Du kannst mitlesen."}{child.until ? ` Freigabe bis ${new Date(child.until).toLocaleDateString("de-DE")}.` : ""}</p>
      {loading ? <Skeleton lines={2} label="Aufgaben werden geladen" /> : <>
        <h3 className="fo-live-subhead">Heute ({plan.doneCount} von {plan.total})</h3>
        <TaskList tasks={plan.today} canWrite={child.canWrite} />
        {soon.length > 0 && <><h3 className="fo-live-subhead">Demnächst</h3><TaskList tasks={soon} canWrite={child.canWrite} /></>}
        {exams.map(e => <p key={e.eventId} className="fo-live-small"><strong>{e.subject}-Arbeit {dayLabel(e.testDay)}</strong> · Lernplan {e.done}/{e.steps.length}</p>)}
        {proj.map(p => <p key={p.project.id} className="fo-live-small"><strong>{p.project.title}</strong> · {p.done}/{p.steps.length} Schritte</p>)}
      </>}
    </section>
  );
}

function TaskList({ tasks, canWrite }: { tasks: ReturnType<typeof useTasks>["tasks"]; canWrite: boolean }) {
  if (!tasks.length) return <p className="fo-live-small">Nichts offen.</p>;
  return (
    <ul className="fo-kid-missions">
      {tasks.map(t => (
        <li key={t.id}>
          <button type="button" disabled={!canWrite} onClick={() => void setTaskDone(t.id, !t.done).then(r => { if (r.ok) announceChange(); })}>
            {t.done ? <CheckCircle2 size={24} aria-hidden="true" /> : <Circle size={24} aria-hidden="true" />}
            <span><strong>{t.title}</strong><small>{t.dueOn ? dayLabel(t.dueOn) : ""}</small></span>
          </button>
        </li>
      ))}
    </ul>
  );
}
