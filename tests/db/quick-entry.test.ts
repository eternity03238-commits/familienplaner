/** Migration 0006: parents enter events and tasks; children only tick off their own tasks. Synthetic data only. */
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool, closePool } from "./helpers.ts";

after(closePool);
type Q = (sql: string, p?: unknown[]) => Promise<Record<string, unknown>[]>;
type Who = "super" | "service" | { sub: string };

async function tx(fn: (q: Q, as: (w: Who) => Promise<void>, fails: (sql: string, p?: unknown[]) => Promise<string | undefined>) => Promise<void>) {
  const c = await pool.connect(); let n = 0;
  const q: Q = async (sql, p = []) => (await c.query(sql, p)).rows;
  const as = async (w: Who) => {
    await c.query("reset role");
    if (w === "super") return;
    await c.query(`set local role ${w === "service" ? "service_role" : "authenticated"}`);
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(w === "service" ? { role: "service_role" } : { sub: w.sub, role: "authenticated" })]);
  };
  const fails = async (sql: string, p: unknown[] = []) => {
    const sp = `s${n++}`; await c.query(`savepoint ${sp}`);
    try { await c.query(sql, p); } catch (e) { await c.query(`rollback to savepoint ${sp}`); return (e as { code?: string }).code; }
    throw new Error(`expected failure: ${sql}`);
  };
  try { await c.query("begin"); await fn(q, as, fails); } finally { await c.query("rollback").catch(() => undefined); c.release(); }
}

async function account(q: Q, as: (w: Who) => Promise<void>) {
  const sub = randomUUID();
  await as("super");
  await q("insert into auth.users(id, email) values ($1, $2)", [sub, `${sub.slice(0, 8)}@familyos.test`]);
  return { sub };
}

/** Two parents, two children, one child device; plus a stranger family. */
async function world(q: Q, as: (w: Who) => Promise<void>) {
  const p1 = await account(q, as), p2 = await account(q, as), dev = await account(q, as), stranger = await account(q, as);
  await as(p1);
  const fam = (await q("select public.create_family('Testfamilie', 'Eins') f"))[0].f as string;
  const a = (await q("select public.add_child($1, 'Alpha') c", [fam]))[0].c as string;
  const b = (await q("select public.add_child($1, 'Beta') c", [fam]))[0].c as string;
  const token = (await q("select public.create_family_invite($1) t", [fam]))[0].t as string;
  const code = (await q("select public.create_child_pairing_code($1) c", [a]))[0].c as string;
  await as(p2); await q("select public.accept_family_invite($1, 'Zwei')", [token]);
  await as("service"); await q("select app_private.redeem_child_pairing($1, $2, 'iPad')", [code, dev.sub]);
  await as(stranger); await q("select public.create_family('Andere', 'Fremd')");
  await as("super");
  const me1 = (await q("select person_id from public.users where auth_user_id = $1", [p1.sub]))[0].person_id as string;
  return { p1, p2, dev, stranger, fam, a, b, me1 };
}
const T1 = "2026-12-04T14:00:00Z", T2 = "2026-12-04T15:00:00Z";

test("parent adds own private, own family-wide and child events; visibility follows the choice", async () => {
  await tx(async (q, as) => {
    const w = await world(q, as);
    await as(w.p1);
    await q("select public.add_event($1, 'Zahnarzt', false, null, $2, $3, 'Praxis', false)", [w.me1, T1, T2]);
    await q("select public.add_event($1, 'Oma kommt', true, '2026-12-06', null, null, null, true)", [w.me1]);
    await q("select public.add_event($1, 'Schwimmen', false, null, $2, $3)", [w.a, T1, T2]);
    const titles = async () => (await q("select title from public.calendar_events order by title")).map(r => r.title);
    assert.deepEqual(await titles(), ["Oma kommt", "Schwimmen", "Zahnarzt"]);
    await as(w.p2);
    assert.deepEqual(await titles(), ["Oma kommt", "Schwimmen"], "partner: family event + child event, not the private one");
    await as(w.dev);
    assert.deepEqual(await titles(), ["Oma kommt", "Schwimmen"], "child A: own event + family event");
    await as(w.stranger);
    assert.deepEqual(await titles(), [], "other family sees nothing");
    await as("super");
    assert.deepEqual((await q("select visibility from public.calendar_events where title in ('Oma kommt', 'Schwimmen', 'Zahnarzt') order by title")).map(r => r.visibility), ["family", "private", "private"]);
  });
});

test("events: validation, no writes for strangers or children, only manual events can be deleted", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.p1);
    assert.equal(await fails("select public.add_event($1, '', false, null, $2, $3)", [w.me1, T1, T2]), "22023", "empty title");
    assert.equal(await fails("select public.add_event($1, 'x', false, null, $2, $2)", [w.me1, T1]), "22023", "end must be after start");
    assert.equal(await fails("select public.add_event($1, 'x', true, null, null, null)", [w.me1]), "22023", "all-day needs a date");
    assert.equal(await fails("select public.add_event($1, 'x', false, null, $2, '2026-12-30T00:00:00Z')", [w.me1, T1]), "22023", "max 14 days");
    await as(w.stranger);
    assert.equal(await fails("select public.add_event($1, 'x', false, null, $2, $3)", [w.a, T1, T2]), "42501", "stranger cannot write into a child's calendar");
    await as(w.dev);
    assert.equal(await fails("select public.add_event($1, 'x', false, null, $2, $3)", [w.a, T1, T2]), "42501", "children cannot add events yet");
    await as(w.p1);
    const ev = (await q("select public.add_event($1, 'Weg damit', false, null, $2, $3) id", [w.a, T1, T2]))[0].id;
    await as(w.stranger);
    assert.equal(await fails("select public.delete_event($1)", [ev]), "42501");
    await as(w.p2);
    await q("select public.delete_event($1)", [ev]);
    await as("super");
    await q("insert into public.calendar_events(owner_person_id, title, all_day, event_date, visibility, source) values ($1, 'Import', true, '2026-12-01', 'private', 'google_calendar')", [w.me1]);
    const imported = (await q("select id from public.calendar_events where source = 'google_calendar'"))[0].id;
    await as(w.p1);
    assert.equal(await fails("select public.delete_event($1)", [imported]), "42501", "imported Google events are not deleted here");
    assert.equal(await fails("insert into public.calendar_events(owner_person_id, title) values ($1, 'direkt')", [w.me1]), "42501", "no direct table writes");
  });
});

test("tasks: guardians add and delete, the child only ticks its own task off, siblings and strangers see nothing", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.p1);
    const t = (await q("select public.add_task($1, 'Mathe S. 42', current_date + 2) id", [w.a]))[0].id;
    await q("select public.add_task($1, 'Vokabeln Unit 3', null)", [w.b]);
    assert.equal(await fails("select public.add_task($1, 'x', current_date + 400)", [w.a]), "22023", "due date range");
    await as(w.dev);
    assert.deepEqual((await q("select title from public.tasks")).map(r => r.title), ["Mathe S. 42"], "child sees only its own task");
    await q("select public.set_task_done($1, true)", [t]);
    assert.equal(await fails("select public.add_task($1, 'x', null)", [w.a]), "42501", "child cannot add tasks");
    assert.equal(await fails("select public.delete_task($1)", [t]), "42501", "child cannot delete");
    assert.equal(await fails("update public.tasks set due_on = current_date + 30 where id = $1", [t]), "42501", "child cannot move the deadline");
    await as(w.p2);
    assert.equal((await q("select status from public.tasks where id = $1", [t]))[0].status, "done", "parent sees the tick immediately");
    await q("select public.set_task_done($1, false)", [t]);
    await as(w.stranger);
    assert.equal(await fails("select public.set_task_done($1, true)", [t]), "42501");
    assert.deepEqual(await q("select 1 from public.tasks"), []);
    await as(w.p2);
    await q("select public.delete_task($1)", [t]);
    await as("super");
    const actions = (await q("select action from public.audit_events where action like 'task.%' order by occurred_at, action")).map(r => r.action);
    assert.deepEqual(actions.sort(), ["task.added", "task.added", "task.deleted", "task.done", "task.reopened"]);
  });
});

test("series (0008): weekly events keep Berlin wall-clock time across DST; monthly clamps; limits enforced", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.p1);
    // Mondays 16:00 Berlin from 2027-03-15 (CET) across the switch on 2027-03-28 (CEST).
    const sid = (await q("select public.add_event_series($1, 'Training', false, null, '2027-03-15T15:00:00Z', '2027-03-15T16:30:00Z', null, false, 'weekly', '2027-04-05') s", [w.a]))[0].s;
    const rows = await q("select to_char(starts_at at time zone 'Europe/Berlin', 'YYYY-MM-DD HH24:MI') l, ends_at - starts_at d from public.calendar_events where series_id = $1 order by starts_at", [sid]);
    assert.deepEqual(rows.map(r => r.l), ["2027-03-15 16:00", "2027-03-22 16:00", "2027-03-29 16:00", "2027-04-05 16:00"]);
    const m = (await q("select public.add_event_series($1, 'Monatsende', true, '2027-01-31', null, null, null, true, 'monthly', '2027-04-30') s", [w.me1]))[0].s;
    assert.deepEqual((await q("select event_date::text d from public.calendar_events where series_id = $1 order by event_date", [m])).map(r => r.d),
      ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"], "month ends clamp instead of skipping");
    await as(w.p2);
    assert.equal((await q("select 1 from public.calendar_events where series_id = $1", [m])).length, 4, "family series visible to the partner");
    await as(w.p1);
    assert.equal(await fails("select public.add_event_series($1, 'x', true, '2027-01-01', null, null, null, false, 'yearly', '2027-02-01')", [w.me1]), "22023");
    assert.equal(await fails("select public.add_event_series($1, 'x', true, '2027-01-01', null, null, null, false, 'daily', '2028-06-01')", [w.me1]), "22023", "max 12 months");
    const daily = (await q("select public.add_event_series($1, 'Täglich', true, '2027-01-01', null, null, null, false, 'daily', '2027-12-31') s", [w.me1]))[0].s;
    assert.equal((await q("select count(*)::int n from public.calendar_events where series_id = $1", [daily]))[0].n, 120, "capped at 120");
    await as(w.stranger);
    assert.equal(await fails("select public.add_event_series($1, 'x', true, '2027-01-01', null, null, null, false, 'weekly', '2027-02-01')", [w.a]), "42501");
    assert.equal(await fails("select public.delete_event_series($1)", [sid]), "42501");
    await as(w.dev);
    assert.equal(await fails("select public.add_event_series($1, 'x', true, '2027-01-01', null, null, null, false, 'weekly', '2027-02-01')", [w.a]), "42501");
  });
});

test("task series: guardians only, deleting removes open future occurrences and keeps done ones", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.p1);
    const sid = (await q("select public.add_task_series($1, 'Vokabeln', current_date, 'weekly', current_date + 27) s", [w.a]))[0].s;
    await as(w.dev);
    const mine = await q("select id, due_on from public.tasks where series_id = $1 order by due_on", [sid]);
    assert.equal(mine.length, 4, "child sees its 4 weekly tasks");
    await q("select public.set_task_done($1, true)", [mine[0].id]);
    assert.equal(await fails("select public.delete_task_series($1)", [sid]), "42501", "child cannot delete a series");
    await as(w.p2);
    assert.equal((await q("select public.delete_task_series($1) n", [sid]))[0].n, 3);
    await as(w.p1);
    assert.deepEqual((await q("select status from public.tasks where series_id = $1", [sid])).map(r => r.status), ["done"], "done tasks remain as a record");
  });
});

test("google family share (0009): owner shares one calendar; partner and child device see it, the other stays private", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as("service");
    const con = (await q("select public.srv_save_google_connection($1, 'eltern@example.com', 'refresh-x') id", [w.me1]))[0].id as string;
    await q("select public.srv_save_google_calendars($1, $2::jsonb)", [con, JSON.stringify([{ id: "home@x", name: "Familie", primary: false }, { id: "me@x", name: "Arbeit", primary: true }])]);
    const g = (id: string, cal: string, title: string) => ({ external_id: `${cal}:${id}`, calendar_id: cal, version: "v1", title, location: "", all_day: false, event_date: null, starts_at: T1, ends_at: T2 });
    const evs = JSON.stringify([g("1", "home@x", "Elternabend"), g("2", "me@x", "Meeting")]);
    await q("select public.srv_apply_google_events($1, '2026-11-01', '2027-01-01', $2::jsonb)", [con, evs]);
    const seen = async () => (await q("select title from public.calendar_events where source = 'google_calendar' order by title")).map(r => r.title);
    await as(w.p2); assert.deepEqual(await seen(), [], "default: partner sees nothing");
    assert.equal((await q("select 1 from public.connection_calendars")).length, 0, "partner cannot read the other's calendar list");
    assert.equal(await fails("select public.set_calendar_family_visible($1, 'home@x', true)", [con]), "42501", "only the owner decides");
    await as(w.p1);
    assert.deepEqual((await q("select name, share_with_family s from public.connection_calendars order by name")).map(r => `${r.name}:${r.s}`), ["Arbeit:false", "Familie:false"]);
    assert.equal((await q("select public.set_calendar_family_visible($1, 'home@x', true) n", [con]))[0].n, 1);
    await as(w.p2); assert.deepEqual(await seen(), ["Elternabend"], "partner sees the shared calendar only");
    await as(w.dev); assert.deepEqual(await seen(), ["Elternabend"], "child device sees family events");
    await as(w.stranger); assert.deepEqual(await seen(), [], "other families see nothing");
    await as("service");
    await q("select public.srv_apply_google_events($1, '2026-11-01', '2027-01-01', $2::jsonb)", [con, evs]);
    await q("select public.srv_save_google_calendars($1, $2::jsonb)", [con, JSON.stringify([{ id: "home@x", name: "Familie (neu)" }, { id: "me@x", name: "Arbeit" }])]);
    await as(w.p2); assert.deepEqual(await seen(), ["Elternabend"], "next sync keeps the choice");
    await as(w.p1); await q("select public.set_calendar_family_visible($1, 'home@x', false)", [con]);
    await as(w.p2); assert.deepEqual(await seen(), [], "switching back hides it again");
    await as(w.p1); assert.equal(await fails("select public.srv_save_google_calendars($1, '[]'::jsonb)", [con]), "42501", "srv_* not for end users");
  });
});

test("audience (0010): 'adults' calendar reaches the partner but not the child device", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as("service");
    const con = (await q("select public.srv_save_google_connection($1, 'eltern@example.com', 'refresh-x') id", [w.me1]))[0].id as string;
    await q("select public.srv_save_google_calendars($1, $2::jsonb)", [con, JSON.stringify([{ id: "me@x", name: "Privat" }])]);
    const ev = JSON.stringify([{ external_id: "me@x:1", calendar_id: "me@x", version: "v1", title: "Friseur", location: "", all_day: false, event_date: null, starts_at: T1, ends_at: T2 }]);
    await q("select public.srv_apply_google_events($1, '2026-11-01', '2027-01-01', $2::jsonb)", [con, ev]);
    const seen = async () => (await q("select title from public.calendar_events where source = 'google_calendar'")).map(r => r.title);
    await as(w.p1);
    assert.equal(await fails("select public.set_calendar_audience($1, 'me@x', 'everyone')", [con]), "22023");
    assert.equal((await q("select public.set_calendar_audience($1, 'me@x', 'adults') n", [con]))[0].n, 1);
    await as(w.p2); assert.deepEqual(await seen(), ["Friseur"], "partner sees it");
    await as(w.dev); assert.deepEqual(await seen(), [], "child device does not");
    await as(w.stranger); assert.deepEqual(await seen(), []);
    await as("service");
    await q("select public.srv_apply_google_events($1, '2026-11-01', '2027-01-01', $2::jsonb)", [con, ev]);
    await as(w.p2); assert.deepEqual(await seen(), ["Friseur"], "sync keeps 'adults'");
    await as(w.p1); await q("select public.set_calendar_family_visible($1, 'me@x', true)", [con]);
    assert.equal((await q("select audience from public.connection_calendars"))[0].audience, "family", "old switch maps onto audience");
    await as(w.dev); assert.deepEqual(await seen(), ["Friseur"]);
  });
});

test("child tasks (0010): a child adds its own homework and asks a parent; it cannot touch parent-set tasks", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.p1);
    const parentTask = (await q("select public.add_task($1, 'Lesen', current_date + 2) t", [w.a]))[0].t;
    await as(w.dev);
    const own = (await q("select public.add_task_by_child($1, 'Mathe S. 34', current_date + 1) t", [w.a]))[0].t;
    const ask = (await q("select public.add_task_by_child($1, 'Elternbrief unterschreiben', current_date + 3) t", [w.me1]))[0].t;
    assert.equal(await fails("select public.add_task_by_child($1, 'x')", [w.b]), "42501", "not for a sibling");
    assert.equal(await fails("select public.add_task_by_child($1, 'x', current_date + 400)", [w.a]), "22023");
    assert.equal(await fails("select public.add_task($1, 'x')", [w.a]), "42501", "children cannot use the parent RPC");
    assert.equal(await fails("update public.tasks set due_on = current_date + 30 where id = $1", [parentTask]), "42501", "no direct writes");
    assert.equal(await fails("select public.delete_task($1)", [parentTask]), "42501", "cannot delete what parents set");
    assert.deepEqual((await q("select title from public.tasks order by title")).map(r => r.title), ["Elternbrief unterschreiben", "Lesen", "Mathe S. 34"], "child sees own tasks and its request");
    await as(w.p1);
    const mine = await q("select title, provenance, created_by_person_id c from public.tasks where id = any($1::uuid[]) order by title", [[own, ask]]);
    assert.deepEqual(mine.map(r => [r.title, r.provenance]), [["Elternbrief unterschreiben", "child"], ["Mathe S. 34", "child"]]);
    await q("select public.set_task_done($1, true)", [ask]);
    await as(w.p2);
    assert.equal((await q("select 1 from public.tasks where id = $1", [ask])).length, 0, "a request to one parent stays with that parent");
    assert.equal((await q("select 1 from public.tasks where id = $1", [own])).length, 1, "both parents see the child's homework");
    await as(w.dev);
    assert.equal((await q("select status from public.tasks where id = $1", [ask]))[0].status, "done", "child sees that Mama did it");
    await q("select public.delete_task($1)", [own]);
    await as(w.stranger);
    assert.equal(await fails("select public.add_task_by_child($1, 'x')", [w.a]), "42501");
  });
});

test("edit (0011): owner edits time and audience; series audience; guardians edit tasks; children and strangers cannot", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.p1);
    const ev = (await q("select public.add_event($1, 'Friseur', false, null, $2, $3) e", [w.me1, T1, T2]))[0].e;
    await q("select public.update_event($1, 'Friseur Anna', true, '2027-01-05', null, null, 'Salon', 'adults')", [ev]);
    const row = (await q("select title, all_day, event_date::text d, location, visibility from public.calendar_events where id = $1", [ev]))[0];
    assert.deepEqual([row.title, row.all_day, row.d, row.location, row.visibility], ["Friseur Anna", true, "2027-01-05", "Salon", "adults"]);
    assert.equal(await fails("select public.update_event($1, 'x', true, '2027-01-05', null, null, null, 'world')", [ev]), "22023");
    await as(w.p2); assert.equal((await q("select 1 from public.calendar_events where id = $1", [ev])).length, 1, "partner sees 'adults'");
    assert.equal(await fails("select public.update_event($1, 'x', true, '2027-01-05', null, null, null, 'family')", [ev]), "42501", "partner cannot edit my event");
    await as(w.dev); assert.equal((await q("select 1 from public.calendar_events where id = $1", [ev])).length, 0, "child does not see it");
    assert.equal(await fails("select public.set_event_audience($1, 'family')", [ev]), "42501");
    await as(w.p1);
    const sid = (await q("select public.add_event_series($1, 'Yoga', true, '2027-01-04', null, null, null, false, 'weekly', '2027-01-25') s", [w.me1]))[0].s;
    const first = (await q("select id from public.calendar_events where series_id = $1 order by event_date limit 1", [sid]))[0].id;
    assert.equal((await q("select public.set_event_audience($1, 'adults', true) n", [first]))[0].n, 4);
    const t = (await q("select public.add_task($1, 'Lesen', current_date + 1) t", [w.a]))[0].t;
    await as(w.p2); await q("select public.update_task($1, 'Lesen S. 10-12', current_date + 3)", [t]);
    await as(w.dev);
    assert.equal(await fails("select public.update_task($1, 'x', current_date + 30)", [t]), "42501", "children never move deadlines");
    await as(w.stranger); assert.equal(await fails("select public.update_task($1, 'x', null)", [t]), "42501");
  });
});

test("ai photo quota (0011): 20 model calls per person and day, counted in the audit log", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.dev);
    for (let i = 0; i < 20; i++) await q("select public.use_ai_photo_quota()");
    assert.equal(await fails("select public.use_ai_photo_quota()"), "54000");
    await as(w.p1);
    assert.equal((await q("select public.use_ai_photo_quota() n"))[0].n, 19, "quota is per person");
  });
});

test("push (0012): own devices only; a request notifies its parent once; the evening overview never leaks", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    const dev = (n: number) => [`https://push.example.org/endpoint-${n}-abcdefgh`, "B".repeat(87), "a".repeat(22)];
    await as(w.p1); await q("select public.save_push_subscription($1, $2, $3)", dev(1));
    await as(w.p2); await q("select public.save_push_subscription($1, $2, $3)", dev(2));
    await as(w.dev); await q("select public.save_push_subscription($1, $2, $3)", dev(3));
    assert.equal((await q("select 1 from public.push_subscriptions")).length, 1, "a person sees only its own devices");
    assert.equal(await fails("insert into public.push_subscriptions(person_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)", [w.a, ...dev(9)]), "42501");
    // request → notice once, only by its creator
    const ask = (await q("select public.add_task_by_child($1, 'Elternbrief', current_date + 1) t", [w.me1]))[0].t;
    const n = (await q("select * from public.request_notice($1)", [ask]))[0];
    assert.deepEqual([n.target, n.from_name, n.title], [w.me1, "Alpha", "Elternbrief"]);
    assert.equal(await fails("select * from public.request_notice($1)", [ask]), "42501", "only once");
    await as(w.p2); assert.equal(await fails("select * from public.request_notice($1)", [ask]), "42501", "only the child that asked");
    assert.equal(await fails("select * from public.srv_daily_digest(current_date + 1)"), "42501", "srv_* not for end users");
    // evening overview for tomorrow
    await as(w.p1);
    await q("select public.add_event($1, 'Friseur', true, current_date + 1, null, null)", [w.me1]);
    const fr = (await q("select id from public.calendar_events where title = 'Friseur'"))[0].id;
    await q("select public.set_event_audience($1, 'adults')", [fr]);
    await q("select public.add_event($1, 'Oma', true, current_date + 1, null, null, null, true)", [w.me1]);
    await q("select public.add_task($1, 'Lesen', current_date + 1)", [w.a]);
    await as("service");
    const rows = await q("select person_id, kind, line from public.srv_daily_digest(current_date + 1) order by kind, line");
    const of = (p: string) => rows.filter(r => r.person_id === p).map(r => `${r.kind}:${r.line}`);
    const childPerson = (await q("select child_person_id c from public.child_devices limit 1"))[0].c as string;
    assert.deepEqual(of(childPerson), ["event:Oma", "task:Lesen"], "child: family event and own mission, never the 'adults' event");
    assert.deepEqual(of(w.me1), ["child_task:Alpha: Lesen", "event:Friseur", "event:Oma", "task:Elternbrief"]);
    const p2 = (await q("select person_id from public.push_subscriptions where endpoint like '%-2-%'"))[0].person_id as string;
    assert.deepEqual(of(p2), ["child_task:Alpha: Lesen", "event:Friseur", "event:Oma"], "partner: adults + family, not the request to the other parent");
    assert.equal((await q("select public.srv_claim_digest(current_date + 1) c"))[0].c, true);
    assert.equal((await q("select public.srv_claim_digest(current_date + 1) c"))[0].c, false, "evening run only once per day");
    await q("select public.srv_push_result($1, false, true)", [dev(1)[0]]);
    assert.equal((await q("select 1 from public.srv_push_targets($1)", [w.me1])).length, 0, "gone devices are removed");
  });
});

test("beste.schule (0013): homework → child tasks, exams → family events; idempotent; vanished items go, ticked ones stay", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as("service");
    assert.equal(await fails("select public.srv_save_beste_connection($1, $1, 'eltern', '{\"access_token\":\"x\"}'::jsonb)", [w.a]), "42501", "only guardians link a child");
    const con = (await q("select public.srv_save_beste_connection($1, $2, 'eltern', '{\"access_token\":\"a\",\"refresh_token\":\"r\"}'::jsonb) id", [w.me1, w.a]))[0].id as string;
    const items = (title: string) => JSON.stringify([
      { external_id: "hw:1", kind: "homework", version: "1", title, subject: "Englisch", date: "2026-12-08" },
      { external_id: "hw:2", kind: "homework", version: "1", title: "Mathe: S. 34", subject: "Mathematik", date: "2026-12-09" },
      { external_id: "ex:9", kind: "exam", version: "1", title: "Klassenarbeit Mathematik", subject: "Mathematik", date: "2026-12-11" }]);
    assert.equal((await q("select public.srv_apply_beste_items($1, '2026-12-01', '2026-12-31', $2::jsonb) n", [con, items("Englisch: Vokabeln")]))[0].n, 3);
    await q("select public.srv_apply_beste_items($1, '2026-12-01', '2026-12-31', $2::jsonb)", [con, items("Englisch: Vokabeln Unit 3")]);
    await as(w.dev);
    const mine = await q("select id, title, provenance, subject from public.tasks where provenance = 'beste_schule' order by title");
    assert.deepEqual(mine.map(r => r.title), ["Englisch: Vokabeln Unit 3", "Mathe: S. 34"], "updated, not duplicated");
    await q("select public.set_task_done($1, true)", [mine[0].id]);
    assert.equal(await fails("select public.delete_task($1)", [mine[1].id]), "42501", "children cannot delete school homework");
    assert.equal((await q("select 1 from public.calendar_events where source = 'beste_schule'")).length, 1, "child sees the exam");
    await as(w.p2); assert.equal((await q("select 1 from public.calendar_events where source = 'beste_schule'")).length, 1, "partner sees the exam");
    await as("service");
    await q("select public.srv_apply_beste_items($1, '2026-12-01', '2026-12-31', '[]'::jsonb)", [con]);
    await as(w.p1);
    assert.deepEqual((await q("select title, status from public.tasks where provenance = 'beste_schule'")).map(r => `${r.title}:${r.status}`), ["Englisch: Vokabeln Unit 3:done"], "open vanished task removed, done one kept");
    assert.equal((await q("select 1 from public.calendar_events where source = 'beste_schule'")).length, 0);
    assert.equal(await fails("select * from public.srv_beste_connections()"), "42501", "srv_* not for end users");
    await as("service");
    assert.equal((await q("select count(*)::int n from public.srv_beste_connections($1)", [w.me1]))[0].n, 1);
    await q("select public.srv_disconnect_beste($1, $2)", [w.me1, con]);
    assert.equal((await q("select count(*)::int n from public.srv_beste_connections()"))[0].n, 0);
  });
});

test("learning plans (0014): exam gets study steps before the date; moves re-plan, done steps stay; double periods merge", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    const day = async (n: number) => (await q("select ((now() at time zone 'Europe/Berlin')::date + $1::int)::text d", [n]))[0].d as string;
    await as("service");
    const con = (await q("select public.srv_save_beste_connection($1, $2, 'eltern', '{\"access_token\":\"a\"}'::jsonb) id", [w.me1, w.a]))[0].id as string;
    const from = await day(0), to = await day(28);
    const apply = (items: object[]) => q("select public.srv_apply_beste_items($1, $2::date, $3::date, $4::jsonb)", [con, from, to, JSON.stringify(items)]);
    const exam = async (n: number) => ({ external_id: "ex:1", kind: "exam", version: String(n), title: "Klassenarbeit Mathematik", subject: "Mathematik", date: await day(n) });
    const hw = async (id: string) => ({ external_id: id, kind: "homework", version: "1", title: "Geschichte: Arbeitsblatt", subject: "Geschichte", date: await day(3) });
    await apply([await exam(6), await hw("hw:1"), await hw("hw:2")]);
    await as(w.dev);
    const steps = async () => (await q("select title, due_on::text d, status from public.tasks where provenance = 'learning_plan' order by due_on"));
    let s = await steps();
    // 0024: a Klassenarbeit with six days ahead gets five steps (one more than before).
    assert.deepEqual(s.map(r => r.title), ["Mathematik-Arbeit: Stoff sammeln: Was kommt dran?", "Mathematik-Arbeit: Hefter und Buch durchgehen", "Mathematik-Arbeit: Üben", "Mathematik-Arbeit: Üben Teil 2", "Mathematik-Arbeit: Probetest und Lücken schließen"]);
    assert.deepEqual(s.map(r => r.d), [await day(0), await day(1), await day(3), await day(4), await day(5)], "spread over the days before the test");
    assert.equal((await q("select 1 from public.tasks where provenance = 'beste_schule'")).length, 1, "same homework in a double period counts once");
    await q("select public.set_task_done(id, true) from public.tasks where title like '%Stoff sammeln%'");
    await as("service"); await apply([await exam(6), await hw("hw:1")]);
    await as(w.dev); assert.equal((await steps()).length, 5, "unchanged date: nothing re-planned");
    await as("service"); await apply([await exam(2), await hw("hw:2")]);
    await as(w.dev);
    s = await steps();
    assert.deepEqual(s.map(r => `${String(r.title).split(": ")[1]}:${r.status}`).sort(), ["Probetest und Lücken schließen:open", "Stoff sammeln und üben:open", "Stoff sammeln:done"], "moved closer: compressed, done step kept");
    assert.equal((await q("select 1 from public.tasks where provenance = 'beste_schule'")).length, 1, "homework kept via its second id");
    await as(w.p1);
    const ev = (await q("select id from public.calendar_events where source = 'beste_schule'"))[0].id;
    assert.equal((await q("select public.create_learning_plan($1) n", [ev]))[0].n, 2, "guardian may re-plan: the two open steps are rebuilt");
    await as(w.stranger); assert.equal(await fails("select public.create_learning_plan($1)", [ev]), "42501", "other families may not");
    await as("service"); await apply([]);
    await as(w.dev); assert.equal((await steps()).length, 0, "test gone: its plan goes too");
  });
});

test("projects (0015): child plans steps for its own task; steps not after the deadline; re-plan keeps done steps; others blocked", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    const day = async (n: number) => (await q("select ((now() at time zone 'Europe/Berlin')::date + $1::int)::text d", [n]))[0].d as string;
    await as(w.dev);
    const me = (await q("select person_id from public.users where auth_user_id = auth.uid()"))[0]?.person_id as string ?? w.a;
    const proj = (await q("select public.add_task_by_child($1, 'Referat Römer', $2::date) id", [w.a, await day(10)]))[0].id as string;
    const plan = async (steps: [string, number][]) => JSON.stringify(await Promise.all(steps.map(async ([title, n]) => ({ title, due_on: await day(n) }))));
    assert.equal((await q("select public.plan_project($1, $2::jsonb) n", [proj, await plan([["Thema klären", 1], ["Infos sammeln", 3], ["Plakat gestalten", 6], ["Vortrag üben", 9]])]))[0].n, 4);
    assert.equal(await fails("select public.plan_project($1, $2::jsonb)", [proj, await plan([["Zu spät", 11]])]), "22023", "no step after the deadline");
    const steps = async () => (await q("select title, status from public.tasks where parent_task_id = $1 order by due_on", [proj])).map(r => `${r.title}:${r.status}`);
    await q("select public.set_task_done(id, true) from public.tasks where parent_task_id = $1 and title = 'Thema klären'", [proj]);
    await q("select public.plan_project($1, $2::jsonb)", [proj, await plan([["Thema klären", 1], ["Infos sammeln", 4], ["Vortrag üben", 9]])]);
    assert.deepEqual(await steps(), ["Thema klären:done", "Infos sammeln:open", "Vortrag üben:open"], "done kept, open replaced");
    assert.equal((await q("select due_on::text d from public.tasks where id = $1", [proj]))[0].d, await day(10), "deadline untouched");
    const step = (await q("select id from public.tasks where parent_task_id = $1 limit 1", [proj]))[0].id;
    assert.equal(await fails("select public.plan_project($1, '[]'::jsonb)", [step]), "22023", "a step is not a project");
    await as(w.p1); assert.equal((await q("select public.plan_project($1, $2::jsonb) n", [proj, await plan([["Gliederung", 5]])]))[0].n, 1, "guardian may plan too");
    await as(w.stranger); assert.equal(await fails("select public.plan_project($1, '[]'::jsonb)", [proj]), "42501");
    void me;
  });
});

test("looks (0016): child sets its own look, guardians may too, others not; only known values", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.dev);
    await q("select public.set_person_look($1, 'forest', 'volcano')", [w.a]);
    assert.deepEqual((await q("select look, world from public.persons where id = $1", [w.a]))[0], { look: "forest", world: "volcano" });
    assert.equal(await fails("select public.set_person_look($1, 'pink', 'volcano')", [w.a]), "22023");
    assert.equal(await fails("select public.set_person_look($1, 'tech', 'observatory')", [w.b]), "42501", "not the sibling's");
    await as(w.p1); await q("select public.set_person_look($1, 'sunset', 'observatory')", [w.b]);
    await as(w.stranger); assert.equal(await fails("select public.set_person_look($1, 'tech', 'observatory')", [w.a]), "42501");
  });
});

test("patchwork (0017): guardian shares one child by link; accepter sees only granted areas, never family data; revoke ends it", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    const other = await account(q, as);
    await as(w.p1);
    await q("select public.add_task($1, 'Mathe S. 34', current_date)", [w.a]);
    await q("select public.add_task($1, 'Beta-Aufgabe', current_date)", [w.b]);
    assert.equal(await fails("select public.create_child_share($1, array['tasks','money'], false)", [w.a]), "22023", "only known areas");
    const token = (await q("select public.create_child_share($1, array['tasks','exams'], false, null) t", [w.a]))[0].t as string;
    await as(w.dev); assert.equal(await fails("select public.create_child_share($1, array['tasks'], false)", [w.a]), "42501", "children cannot share");
    await as(other);
    assert.equal(await fails("select public.accept_child_share('wrong', 'Papa')"), "22023");
    const child = (await q("select public.accept_child_share($1, 'Papa') c", [token]))[0].c;
    assert.equal(child, w.a);
    assert.equal(await fails("select public.accept_child_share($1, 'Papa')", [token]), "22023", "single use");
    assert.deepEqual((await q("select title from public.tasks order by title")).map(r => r.title), ["Mathe S. 34"], "only the shared child's tasks");
    assert.deepEqual((await q("select child_name, scopes from public.my_shared_children()")).map(r => `${r.child_name}:${(r.scopes as string[]).join(",")}`), ["Alpha:exams,school,tasks"]);
    assert.equal((await q("select count(*)::int n from public.my_family()"))[0].n, 0, "not a family member");
    assert.equal((await q("select 1 from public.persons where id = $1", [w.b])).length, 0, "sibling invisible");
    assert.equal(await fails("select * from public.child_shares($1)", [w.a]), "42501", "cannot see other shares");
    const tid = (await q("select id from public.tasks"))[0].id;
    assert.equal(await fails("select public.set_task_done($1, true)", [tid]), "42501", "read-only share cannot tick off");
    await as(w.p1);
    const t2 = (await q("select public.create_child_share($1, array['tasks'], true, null) t", [w.a]))[0].t as string;
    const third = await account(q, as); await as(third);
    await q("select public.accept_child_share($1, 'Oma')", [t2]);
    await q("select public.set_task_done($1, true)", [tid]);
    assert.equal(await fails("select public.update_task($1, 'neu', null)", [tid]), "42501", "but no other changes");
    await as(other);
    await as(w.p2);
    const shares = await q("select grantee_person_id, grantee_name from public.child_shares($1)", [w.a]);
    assert.deepEqual(shares.map(r => r.grantee_name), ["Oma", "Papa"], "second guardian sees the shares");
    assert.equal((await q("select public.revoke_child_share($1, $2) n", [w.a, shares[1].grantee_person_id]))[0].n, 3);
    await as(other); assert.equal((await q("select 1 from public.tasks")).length, 0, "revoked: nothing visible");
  });
});

test("0018: kinds, done time, school-night series, series days, tests get a learning plan, school refresh", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    const day = async (n: number) => (await q("select ((now() at time zone 'Europe/Berlin')::date + $1::int)::text d", [n]))[0].d as string;
    await as(w.p1);
    const series = (await q("select public.add_task_series($1, 'Ranzen packen', $2::date, 'schoolnights', $3::date) s", [w.a, await day(0), await day(13)]))[0].s;
    const dows = (await q("select distinct extract(isodow from due_on)::int d from public.tasks where series_id = $1 order by 1", [series])).map(r => r.d);
    assert.deepEqual(dows, [1, 2, 3, 4, 7], "Sunday to Thursday only");
    assert.ok((await q("select bool_and(kind = 'routine') k from public.tasks where series_id = $1", [series]))[0].k, "series are routines");
    const daily = (await q("select public.add_task_series($1, 'Lesen', $2::date, 'daily', $3::date) s", [w.a, await day(0), await day(13)]))[0].s;
    const removed = (await q("select public.set_series_days($1, 'schooldays') n", [daily]))[0].n as number;
    assert.ok(removed >= 3 && removed <= 5, "weekend days removed");
    assert.equal((await q("select 1 from public.tasks where series_id = $1 and extract(isodow from due_on) in (6, 7)", [daily])).length, 0);
    const one = (await q("select public.add_task($1, 'Zimmer aufräumen', current_date) id", [w.a]))[0].id;
    assert.equal((await q("select public.set_task_kind($1, 'routine', true) n", [one]))[0].n, 1);
    assert.equal(await fails("select public.set_task_kind($1, 'spass', true)", [one]), "22023");
    await as(w.dev);
    assert.equal(await fails("select public.set_task_kind($1, 'school', true)", [one]), "42501", "children cannot reclassify");
    await q("select public.set_task_done($1, true)", [one]);
    assert.ok((await q("select done_at from public.tasks where id = $1", [one]))[0].done_at, "done time recorded, child may tick");
    await q("select public.set_task_done($1, false)", [one]);
    assert.equal((await q("select done_at from public.tasks where id = $1", [one]))[0].done_at, null);
    assert.equal(await fails("select public.update_task($1, 'neu', null)", [one]), "42501", "still no other changes");
    assert.equal((await q("select public.request_school_refresh() n"))[0].n, 0, "no connection yet");
    await as("service");
    const con = (await q("select public.srv_save_beste_connection($1, $2, 'eltern', '{\"access_token\":\"a\"}'::jsonb) id", [w.me1, w.a]))[0].id as string;
    await q("select public.srv_apply_beste_items($1, $2::date, $3::date, $4::jsonb)", [con, await day(0), await day(28),
      JSON.stringify([{ external_id: "ex:5", kind: "exam", version: "1", title: "Test Geografie", subject: "Geografie", date: await day(3) }])]);
    await as(w.dev);
    assert.deepEqual((await q("select title from public.tasks where provenance = 'learning_plan' order by due_on")).map(r => r.title),
      ["Geografie-Test: Stoff sammeln: Was kommt dran?", "Geografie-Test: Üben", "Geografie-Test: Probetest und Lücken schließen"]);
    assert.equal((await q("select public.request_school_refresh() n"))[0].n, 0, "just imported: nothing to do");
    await as("super"); await q("update public.integration_connections set last_synced_at = now() - interval '1 hour' where id = $1", [con]);
    await as(w.dev);
    assert.equal((await q("select public.request_school_refresh() n"))[0].n, 1, "child asks for fresh school data");
    assert.equal((await q("select public.request_school_refresh() n"))[0].n, 0, "not again within 15 minutes");
    await as("service");
    assert.deepEqual((await q("select connection_id from public.srv_beste_due(3)")).map(r => r.connection_id), [con]);
    await as(w.p1); assert.equal(await fails("select * from public.srv_beste_due(3)"), "42501");
  });
});

test("0019: one timer per person; alarm handed out once; tick token only from Vault", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.p1); const task = (await q("select public.add_task($1, 'Mathe S. 34', current_date) id", [w.a]))[0].id;
    await as(w.dev);
    await q("select public.set_timer_alarm($1, 'Mathe S. 34', 1)", [task]);
    await q("select public.set_timer_alarm($1, 'Mathe S. 34', 1)", [task]);
    assert.equal((await q("select 1 from public.timer_alarms")).length, 1, "one timer per person");
    assert.equal(await fails("select public.set_timer_alarm(null, 'x', 9000)"), "22023", "max 2 hours");
    await as(w.p2); assert.equal((await q("select 1 from public.timer_alarms")).length, 0, "others do not see it");
    await as("service");
    await q("select pg_sleep(1.1)");
    assert.equal((await q("select title from public.srv_claim_timer_alarms()")).map(r => r.title).join(), "Mathe S. 34");
    assert.equal((await q("select 1 from public.srv_claim_timer_alarms()")).length, 0, "only once");
    assert.equal((await q("select public.srv_tick_ok('nope') ok"))[0].ok, false);
    await as("super"); const tok = (await q("select decrypted_secret t from vault.decrypted_secrets where name = 'familyos_tick_token'"))[0].t;
    await as("service"); assert.equal((await q("select public.srv_tick_ok($1) ok", [tok]))[0].ok, true);
    await as(w.dev); await q("select public.cancel_timer_alarm()");
    assert.equal(await fails("select public.srv_tick_ok('x')"), "42501");
  });
});

test("0020: mood barometer – child writes own; guardians see mood, texts only when shared", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.p1); assert.equal(await fails("select public.save_mood(4, 'a', 'b', 'c', false)"), "42501", "children only");
    await as(w.dev);
    await q("select public.save_mood(4, 'Mathe lief gut', 'früher anfangen', 'Ich freue mich aufs Wochenende', false)");
    await q("select public.save_mood(5, 'Mathe lief gut', 'früher anfangen', 'Ich freue mich aufs Wochenende', false)");
    assert.equal((await q("select 1 from public.mood_checkins")).length, 1, "one entry per day");
    assert.equal(await fails("select public.save_mood(9, null, null, null, false)"), "22023");
    await as(w.p1);
    let m = (await q("select mood, went_well from public.family_moods($1, 7)", [w.a]))[0];
    assert.deepEqual([m.mood, m.went_well], [5, null], "mood yes, text no");
    assert.equal((await q("select 1 from public.mood_checkins")).length, 0, "no direct reads for parents");
    await as(w.dev); await q("select public.save_mood(5, 'Mathe lief gut', null, null, true)");
    await as(w.p1); m = (await q("select went_well from public.family_moods($1, 7)", [w.a]))[0];
    assert.equal(m.went_well, "Mathe lief gut", "shared by the child");
    await as(w.stranger); assert.equal(await fails("select * from public.family_moods($1, 7)", [w.a]), "42501");
  });
});

test("0021: guardians learn in the evening what stayed open today; once per day; server only", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.p1);
    const a = (await q("select public.add_task($1, 'Dehnübungen', current_date) id", [w.a]))[0].id;
    await q("select public.add_task($1, 'Mathe S. 34', current_date)", [w.a]);
    await q("select public.add_task($1, 'Morgen erst', current_date + 1)", [w.a]);
    await as(w.dev); await q("select public.set_task_done($1, true)", [a]);
    await as("service");
    const rows = await q("select guardian_person_id g, child_name, title from public.srv_missed_tasks(current_date) order by g, title");
    assert.deepEqual([...new Set(rows.map(r => r.title))], ["Mathe S. 34"], "only open tasks of today");
    assert.equal(new Set(rows.map(r => r.g)).size, 2, "both verified guardians");
    assert.equal((await q("select public.srv_claim_missed(current_date) c"))[0].c, true);
    assert.equal((await q("select public.srv_claim_missed(current_date) c"))[0].c, false, "once per day");
    await as(w.p1); assert.equal(await fails("select * from public.srv_missed_tasks(current_date)"), "42501");
  });
});

test("0022: stars by the server on tick-off (once), steps and early count, re-open takes back; goals, wishes, redeem; siblings blind", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.p1);
    const t1 = (await q("select public.add_task($1, 'Mathe S. 34', current_date) id", [w.a]))[0].id;
    const t2 = (await q("select public.add_task($1, 'Vokabeln', current_date + 2) id", [w.a]))[0].id;
    const goal = (await q("select public.create_reward_goal($1, 'Kinoabend', 'stars', 3) id", [w.a]))[0].id;
    const fam = (await q("select public.create_reward_goal(null, 'Pizza-Abend', 'takt_days', 5) id"))[0].id;
    await q("select public.add_task($1, 'Beta-Aufgabe', current_date)", [w.b]);
    await as(w.dev);
    assert.equal(await fails("insert into public.star_ledger(child_person_id, reason, delta) values ($1, 'task', 5)", [w.a]), "42501", "no self-awarded stars");
    await q("select public.set_task_done($1, true)", [t1]);
    await q("select public.set_task_done($1, true)", [t2]);
    const s = (await q("select * from public.star_summary($1)", [w.a]))[0];
    assert.equal(s.total, 3, "1 + (1 + 1 early)");
    await q("select public.set_task_done($1, false)", [t1]); await q("select public.set_task_done($1, true)", [t1]);
    assert.equal((await q("select * from public.star_summary($1)", [w.a]))[0].total, 3, "re-tick does not double");
    const goals = await q("select title, progress, status from public.my_reward_goals() order by title");
    assert.deepEqual(goals.map(g => `${g.title}:${g.progress}`), ["Kinoabend:3", "Pizza-Abend:0"]);
    await q("select public.redeem_reward($1)", [goal]);
    assert.equal(await fails("select public.redeem_reward($1)", [fam]), "22023", "family goal not reached");
    const wish = (await q("select public.propose_reward('Zoo-Besuch') id"))[0].id;
    assert.equal(await fails("select public.create_reward_goal($1, 'x', 'stars', 1)", [w.a]), "42501", "children do not set goals");
    assert.equal(await fails("select * from public.star_summary($1)", [w.b]), "42501", "sibling stars hidden");
    await as(w.p2);
    const seen = await q("select title, status from public.my_reward_goals() order by title");
    assert.deepEqual(seen.map(g => `${g.title}:${g.status}`), ["Kinoabend:redeem_requested", "Pizza-Abend:active", "Zoo-Besuch:proposed"]);
    await q("select public.decide_reward($1, true, 'stars', 20)", [wish]);
    await q("select public.close_reward($1, true)", [goal]);
    await as(w.stranger);
    assert.equal((await q("select 1 from public.my_reward_goals()")).length, 0);
    assert.equal(await fails("select public.close_reward($1, true)", [fam]), "42501");
  });
});

test("0023: adults give tasks to themselves and each other (also daily); manage only own/given ones; children and strangers not", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.p2); const me2 = (await q("select person_id from public.users where auth_user_id = auth.uid()"))[0].person_id;
    const own2 = (await q("select public.add_task($1, 'Steuer machen', current_date) id", [me2]))[0].id;
    await as(w.p1);
    const self = (await q("select public.add_task($1, 'Arzt anrufen', current_date) id", [w.me1]))[0].id;
    const given = (await q("select public.add_task($1, 'Müll rausbringen', current_date) id", [me2]))[0].id;
    const series = (await q("select public.add_task_series($1, 'Dehnübungen', current_date, 'daily', current_date + 6) s", [w.me1]))[0].s;
    assert.equal((await q("select 1 from public.tasks where series_id = $1", [series])).length, 7, "daily for oneself");
    await q("select public.set_task_done($1, true)", [self]);
    await q("select public.update_task($1, 'Arzt anrufen (Termin)', current_date)", [self]);
    assert.equal(await fails("select public.update_task($1, 'x', null)", [own2]), "42501", "not the partner's own tasks");
    assert.equal(await fails("select public.delete_task($1)", [own2]), "42501");
    await q("select public.delete_task($1)", [given]);
    await as(w.dev); assert.equal(await fails("select public.add_task($1, 'x', current_date)", [w.me1]), "42501", "children use add_task_by_child");
    await as(w.stranger); assert.equal(await fails("select public.add_task($1, 'x', current_date)", [w.me1]), "42501");
  });
});

test("0024: exam topic shapes the plan (a test stays small), a new topic re-plans; reassign by adults only; unique Takt colours", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    const day = async (n: number) => (await q("select ((now() at time zone 'Europe/Berlin')::date + $1::int)::text d", [n]))[0].d as string;
    await as("service");
    const con = (await q("select public.srv_save_beste_connection($1, $2, 'eltern', '{\"access_token\":\"a\"}'::jsonb) id", [w.me1, w.a]))[0].id as string;
    const apply = async (topic: string | null) => q("select public.srv_apply_beste_items($1, $2::date, $3::date, $4::jsonb)",
      [con, await day(0), await day(28), JSON.stringify([{ external_id: "ex:9", kind: "exam", version: "1", title: "Test Geographie", subject: "Geographie", date: await day(8), topic }])]);
    await apply("Klimazonen\nEuropas   ");
    await as(w.dev);
    const steps = async () => (await q("select title from public.tasks where provenance = 'learning_plan' order by due_on")).map(r => r.title);
    assert.deepEqual(await steps(), ["Geographie-Test: Was kommt dran? Klimazonen Europas", "Geographie-Test: Üben: Klimazonen Europas", "Geographie-Test: Probetest und Lücken schließen"], "short test: three steps, with the topic");
    assert.equal((await q("select topic from public.calendar_events where source = 'beste_schule'"))[0].topic, "Klimazonen Europas", "topic cleaned to one line");
    await as("service"); await apply("Flüsse");
    // 0027: a new school topic is merged with the old one (never overwrites) and re-plans the open steps.
    await as(w.dev); assert.ok((await steps()).some(t => String(t).startsWith("Geographie-Test: Üben: Klimazonen Europas · Flüsse")), (await steps()).join(" | "));

    // reassign: a child's request to parent 1 goes on to parent 2; children and strangers cannot.
    await as(w.dev);
    const req = (await q("select public.add_task_by_child($1, 'Schrank umstellen', null) id", [w.me1]))[0].id as string;
    assert.equal(await fails("select public.reassign_task($1, $2)", [req, w.a]), "42501", "children cannot reassign");
    await as("super");
    const me2 = (await q("select person_id from public.users where auth_user_id = $1", [w.p2.sub]))[0].person_id as string;
    await as(w.p1);
    assert.equal((await q("select public.reassign_task($1, $2) n", [req, me2]))[0].n, 1);
    await as(w.p2); assert.equal((await q("select child_person_id from public.tasks where id = $1", [req]))[0].child_person_id, me2, "now with parent 2");
    await as(w.stranger); assert.equal(await fails("select public.reassign_task($1, $2)", [req, w.a]), "42501", "strangers cannot");

    // Takt colours: own and child's; no two members of a family share one; partners see each other's choice.
    await as(w.p1);
    await q("select public.set_takt_color($1, 'teal')", [w.me1]);
    await q("select public.set_takt_color($1, 'coral')", [w.a]);
    assert.equal(await fails("select public.set_takt_color($1, 'teal')", [w.b]), "23505", "taken in the family");
    assert.equal(await fails("select public.set_takt_color($1, 'gold')", [w.b]), "22023");
    await as(w.p2);
    assert.equal(await fails("select public.set_takt_color($1, 'violet')", [w.me1]), "42501", "not for the partner");
    const colors = Object.fromEntries((await q("select person_id, color from public.family_takt_colors()")).map(r => [r.person_id, r.color]));
    assert.equal(colors[w.me1], "teal"); assert.equal(colors[w.a], "coral");
    await as(w.stranger); assert.equal((await q("select * from public.family_takt_colors()")).length, 0);
  });
});

test("0025: a diary photo adds its topic to the matching test; the plan is rebuilt; others may not", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    const day = async (n: number) => (await q("select ((now() at time zone 'Europe/Berlin')::date + $1::int)::text d", [n]))[0].d as string;
    await as("service");
    const con = (await q("select public.srv_save_beste_connection($1, $2, 'eltern', '{\"access_token\":\"a\"}'::jsonb) id", [w.me1, w.a]))[0].id as string;
    await q("select public.srv_apply_beste_items($1, $2::date, $3::date, $4::jsonb)", [con, await day(0), await day(28),
      JSON.stringify([{ external_id: "ex:7", kind: "exam", version: "1", title: "Test Geographie", subject: "Geographie", date: await day(5) }])]);
    await as(w.dev);
    const ev = (await q("select id from public.calendar_events where source = 'beste_schule'"))[0].id as string;
    assert.ok(Number((await q("select public.add_exam_topic($1, 'Maßstab, Atlas') n", [ev]))[0].n) > 0, "child adds the topic, plan rebuilt");
    assert.ok((await q("select 1 from public.tasks where title like '%Üben: Maßstab, Atlas%'")).length === 1);
    assert.equal((await q("select public.add_exam_topic($1, 'Maßstab') n", [ev]))[0].n, 0, "already contained: nothing changes");
    await as(w.p1); await q("select public.add_exam_topic($1, 'Bundesländer')", [ev]);
    assert.equal((await q("select topic from public.calendar_events where id = $1", [ev]))[0].topic, "Maßstab, Atlas · Bundesländer");
    await as(w.stranger); assert.equal(await fails("select public.add_exam_topic($1, 'x')", [ev]), "42501");
  });
});

test("0026: long topics are cut at a word; the same child entry for the same day is not added twice", async () => {
  await tx(async (q, as) => {
    const w = await world(q, as);
    const day = async (n: number) => (await q("select ((now() at time zone 'Europe/Berlin')::date + $1::int)::text d", [n]))[0].d as string;
    await as("service");
    const con = (await q("select public.srv_save_beste_connection($1, $2, 'eltern', '{\"access_token\":\"a\"}'::jsonb) id", [w.me1, w.a]))[0].id as string;
    await q("select public.srv_apply_beste_items($1, $2::date, $3::date, $4::jsonb)", [con, await day(0), await day(28),
      JSON.stringify([{ external_id: "ex:8", kind: "exam", version: "1", title: "Test Geographie", subject: "Geographie", date: await day(5),
        topic: "LK: Maßstab berechnen, Atlassuche, Großlandschaften Deutschlands, Bundesländer" }])]);
    await as(w.dev);
    const titles = (await q("select title from public.tasks where provenance = 'learning_plan'")).map(r => String(r.title));
    assert.ok(titles.includes("Geographie-Test: Üben: LK: Maßstab berechnen, Atlassuche, Großlandschaften …"), titles.join(" | "));
    const add = async () => (await q("select public.add_task_by_child($1, '  Mathe  S. 34 Nr. 2 ', $2::date) id", [w.a, await day(2)]))[0].id;
    const first = await add(), second = await add();
    assert.equal(second, first, "same task, same day: the existing one is returned");
    assert.equal((await q("select 1 from public.tasks where title like 'Mathe%S. 34%'")).length, 1);
    const other = (await q("select public.add_task_by_child($1, 'Mathe S. 34 Nr. 2', $2::date) id", [w.a, await day(3)]))[0].id;
    assert.notEqual(other, first, "another day is another task");
    // The full diary text is kept (up to 2000 characters), only the step titles are short.
    const ev = (await q("select id from public.calendar_events where source = 'beste_schule'"))[0].id as string;
    const long = "Teilbarkeitsregeln bis 10 ohne 7, schriftlich rechnen, Potenzieren, Quadratzahlen bis 40, ".repeat(12);
    await q("select public.add_exam_topic($1, $2)", [ev, long]);
    assert.ok(String((await q("select topic from public.calendar_events where id = $1", [ev]))[0].topic).length > 1000, "long text kept");
    assert.ok((await q("select title from public.tasks where plan_event_id = $1", [ev])).every(r => String(r.title).length <= 120), "titles stay short");
  });
});

test("0027: beste.schule never overwrites the diary text; a fuller second photo replaces its shorter part", async () => {
  await tx(async (q, as) => {
    const w = await world(q, as);
    const day = async (n: number) => (await q("select ((now() at time zone 'Europe/Berlin')::date + $1::int)::text d", [n]))[0].d as string;
    await as("service");
    const con = (await q("select public.srv_save_beste_connection($1, $2, 'eltern', '{\"access_token\":\"a\"}'::jsonb) id", [w.me1, w.a]))[0].id as string;
    const sync = async (topic: string) => q("select public.srv_apply_beste_items($1, $2::date, $3::date, $4::jsonb)", [con, await day(0), await day(28),
      JSON.stringify([{ external_id: "ex:5", kind: "exam", version: topic, title: "Klassenarbeit Mathematik", subject: "Mathematik", date: await day(6), topic }])]);
    await sync("LB 1 Natürliche Zahlen");
    await as(w.dev);
    const ev = (await q("select id from public.calendar_events where source = 'beste_schule'"))[0].id as string;
    const topic = async () => String((await q("select topic from public.calendar_events where id = $1", [ev]))[0].topic);
    await q("select public.add_exam_topic($1, 'Teilbarkeitsregeln (bis 10 ohne 7), schriftlich Rechnen, Vorrang')", [ev]);
    await q("select public.add_exam_topic($1, 'Teilbarkeitsregeln (bis 10 ohne 7), schriftlich Rechnen, Vorrangregeln, Terme')", [ev]);
    assert.equal(await topic(), "LB 1 Natürliche Zahlen · Teilbarkeitsregeln (bis 10 ohne 7), schriftlich Rechnen, Vorrangregeln, Terme", "longer version replaces the cut one");
    await as("service"); await sync("LB 1 Natürliche Zahlen");
    await as(w.dev); assert.ok((await topic()).includes("Vorrangregeln, Terme"), "a new sync keeps the diary text");
    await as("service"); await sync("LB 2 Brüche");
    await as(w.dev); assert.ok((await topic()).includes("LB 2 Brüche") && (await topic()).includes("Terme"), "a new school topic is added, the diary text stays");
  });
});

test("0028: a child's task keeps the long diary text; the same task again with more text keeps the longer text", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    const day = async (n: number) => (await q("select ((now() at time zone 'Europe/Berlin')::date + $1::int)::text d", [n]))[0].d as string;
    await as(w.dev);
    const long = "Lesen S. 50–54, Fragen 1–6 schriftlich beantworten, unbekannte Wörter markieren und im Wörterbuch nachschlagen, ".repeat(3);
    const id = (await q("select public.add_task_by_child($1, 'Deutsch: Lesen', $2::date, 'Lesen S. 50–54') id", [w.a, await day(2)]))[0].id;
    const again = (await q("select public.add_task_by_child($1, 'Deutsch: Lesen', $2::date, $3) id", [w.a, await day(2), long]))[0].id;
    assert.equal(again, id, "same task");
    assert.ok(String((await q("select details from public.tasks where id = $1", [id]))[0].details).length > 200, "longer text kept");
    assert.equal(await fails("update public.tasks set title = 'x' where id = $1", [id]), "42501", "the title is still the parents' to change");
    await as(w.p1); assert.ok((await q("select details from public.tasks where id = $1", [id]))[0].details, "parents see the text");
  });
});

test("0029: a child puts a diary entry (Wandertag) into its own calendar; guardians see it; no doubles; parents use add_event", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    const day = async (n: number) => (await q("select ((now() at time zone 'Europe/Berlin')::date + $1::int)::text d", [n]))[0].d as string;
    await as(w.dev);
    const id = (await q("select public.add_event_by_child('Wandertag', $1::date, 'Treffpunkt 8 Uhr Schule') id", [await day(4)]))[0].id;
    const again = (await q("select public.add_event_by_child('wandertag', $1::date, 'Treffpunkt 8 Uhr Schule, Rucksack mit Trinken und Regenjacke') id", [await day(4)]))[0].id;
    assert.equal(again, id, "same day, same entry: one event");
    assert.ok(String((await q("select topic from public.calendar_events where id = $1", [id]))[0].topic).includes("Regenjacke"), "longer text kept");
    assert.equal(await fails("select public.add_event_by_child('Ausflug', '2030-01-01')"), "22023", "not years ahead");
    assert.equal(await fails("select public.add_event($1, 'Party', true, $2::date, null, null)", [w.a, await day(2)]), "42501", "add_event stays closed for children");
    await as(w.p1); assert.equal((await q("select owner_person_id from public.calendar_events where id = $1", [id]))[0].owner_person_id, w.a, "guardian sees it, owned by the child");
    assert.equal(await fails("select public.add_event_by_child('x', $1::date)", [await day(1)]), "42501", "parents use add_event");
    await as(w.stranger); assert.equal((await q("select 1 from public.calendar_events where id = $1", [id])).length, 0);
  });
});

test("learning journeys (0030): child saves its own; parents see the outline only; order-safe and idempotent", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as(w.p1);
    const ta = (await q("select public.add_task($1, 'Brüche üben', current_date + 2) t", [w.a]))[0].t;
    const tb = (await q("select public.add_task($1, 'Lesen', current_date + 2) t", [w.b]))[0].t;
    const save = "select public.save_learning_journey($1, 'fractions', $2, 4, $3, 0, $4, $5, $6, $7, 'new', $8, $9) j";
    assert.equal(await fails(save, [ta, "in_progress", 1, 0, 0, false, 5, null, "2026-12-06T10:00:00Z"]), "42501", "parents do not write journeys");
    await as(w.dev);
    const j = (await q(save, [ta, "in_progress", 1, 1, 2, false, 5, null, "2026-12-06T10:00:00Z"]))[0].j;
    assert.equal(await fails(save, [tb, "in_progress", 1, 0, 0, false, 5, null, "2026-12-06T10:00:00Z"]), "42501", "not a sibling's task");
    assert.equal(await fails(save, [ta, "in_progress", 5, 0, 0, false, 5, null, "2026-12-06T10:01:00Z"]), "23514", "more steps than exist");
    assert.equal(await fails(save, [ta, "in_progress", 1, 3, 2, false, 5, null, "2026-12-06T10:01:00Z"]), "23514", "more correct than checked");
    assert.equal(await fails(save, [ta, "flying", 1, 0, 0, false, 5, null, "2026-12-06T10:01:00Z"]), "23514", "unknown state");
    assert.equal(await fails("select public.save_learning_journey($1, 'x', 'paused', 1, 0, 0, 0, 0, false, 1, 'meh', null, now())", [ta]), "22023");
    // newer snapshot wins; the help flag never drops back; a late older one is ignored
    await q(save, [ta, "paused", 3, 3, 4, true, 12, "some", "2026-12-06T10:20:00Z"]);
    await q(save, [ta, "in_progress", 2, 1, 2, false, 8, null, "2026-12-06T10:10:00Z"]);
    assert.equal(await fails("select * from public.learning_journeys"), "42501", "no direct table access");
    const mine = (await q("select * from public.my_learning_journeys()"))[0];
    assert.deepEqual([mine.state, mine.steps_done, mine.checked_correct, mine.asked_parent, mine.active_minutes, mine.self_before, mine.self_after], ["paused", 3, 3, true, 12, "new", "some"]);
    await q(save, [ta, "completed", 4, 4, 4, false, 15, "sure", "2026-12-06T10:30:00Z"]);
    await q(save, [ta, "in_progress", 1, 0, 0, false, 99, null, "2026-12-06T11:00:00Z"]);
    assert.equal((await q("select state from public.my_learning_journeys()"))[0].state, "completed", "finished stays finished");
    for (const parent of [w.p1, w.p2]) {
      await as(parent);
      const rows = await q("select * from public.learning_overview()");
      assert.equal(rows.length, 1);
      assert.deepEqual([rows[0].id, rows[0].task_title, rows[0].state, rows[0].steps_done, rows[0].checked_total, rows[0].asked_parent, rows[0].active_minutes], [undefined, "Brüche üben", "completed", 4, 4, true, 15]);
      assert.ok(!("self_before" in rows[0]) && !("self_after" in rows[0]), "self-assessment stays private");
      assert.equal((await q("select * from public.my_learning_journeys()")).length, 0);
      assert.equal(await fails("select * from public.learning_reflections"), "42501");
    }
    await as(w.stranger);
    assert.equal((await q("select * from public.learning_overview()")).length, 0, "other families see nothing");
    await as(w.p1); await q("select public.delete_task($1)", [ta]);
    await as("super");
    assert.equal((await q("select count(*)::int n from public.learning_journeys where id = $1", [j]))[0].n, 0, "journey goes with its task");
  });
});

test("0031: the tick calls the app only when there is work; failed beste.schule backs off, reauth stops", async () => {
  await tx(async (q, as, fails) => {
    const w = await world(q, as);
    await as("super");
    // No other test data may make the gate true: work only on this world's rows, at a quiet night time.
    await q("delete from public.timer_alarms"); await q("update public.integration_connections set revoked_at = now() where provider = 'beste_schule'");
    const night = "2026-12-15T03:00:00+01:00";
    const gate = async (at = night) => (await q("select app_private.tick_has_work($1::timestamptz) ok", [at]))[0].ok;
    assert.equal(await gate(), false, "nothing to do at night: no call to the app");
    await q("insert into public.timer_alarms(person_id, title, fires_at) values ($1, 'Mathe', $2::timestamptz - interval '1 minute')", [w.me1, night]);
    assert.equal(await gate(), true, "due timer alarm");
    await q("delete from public.timer_alarms");
    assert.equal(await gate("2026-12-15T17:35:00+01:00"), true, "evening overview window");
    await q("insert into app_private.push_digest_runs(day) values ('2026-12-16') on conflict do nothing");
    assert.equal(await gate("2026-12-15T17:35:00+01:00"), false, "overview already sent");
    assert.equal(await gate("2026-12-15T20:35:00+01:00"), true, "missed-tasks window");
    await q("insert into app_private.missed_runs(day) values ('2026-12-15') on conflict do nothing");
    assert.equal(await gate("2026-12-15T20:35:00+01:00"), false, "missed tasks already sent");

    await as("service");
    const con = (await q("select public.srv_save_beste_connection($1, $2, 'eltern', '{\"access_token\":\"a\"}'::jsonb) id", [w.me1, w.a]))[0].id as string;
    await as("super"); await q("update public.integration_connections set last_synced_at = now() - interval '1 hour', sync_requested_at = now() where id = $1", [con]);
    assert.equal(await gate(), true, "asked-for school import");
    await as("service"); assert.deepEqual((await q("select connection_id from public.srv_beste_due(3)")).map(r => r.connection_id), [con]);
    await q("select public.srv_mark_sync_failed($1, 'http_500', false)", [con]);
    assert.equal((await q("select 1 from public.srv_beste_due(3)")).length, 0, "after a failure: no retry within 30 minutes");
    await as("super"); assert.equal(await gate(), false);
    await q("update public.sync_runs set started_at = now() - interval '31 minutes', ended_at = now() - interval '31 minutes' where connection_id = $1", [con]);
    assert.equal(await gate(), true, "retried after 30 minutes");
    await q("update public.integration_connections set status = 'reauth_required' where id = $1", [con]);
    assert.equal(await gate(), false, "needs a new sign-in: no more retries");
    await as("service"); assert.equal(await fails("select app_private.tick_has_work()"), "42501", "gate is internal");
  });
});
