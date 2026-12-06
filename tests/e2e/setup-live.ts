/**
 * End-to-end check of the live setup backend against the local Supabase stack (CI job `supabase-local`).
 * Real GoTrue email + password sign-up (no confirmation mail), real PostgREST RPCs, real RLS.
 * Synthetic addresses only (@familyos.test). Never point this at a hosted project.
 */
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { liveBackend } from "../../apps/web/lib/setup/backend.ts";
import { redeemPairing } from "../../apps/web/lib/server/pairing.ts";

const API = process.env.SUPABASE_API_URL ?? "http://127.0.0.1:54321";
const KEY = process.env.SUPABASE_ANON_KEY;
if (!KEY) throw new Error("SUPABASE_ANON_KEY missing (supabase status -o env)");
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(API)) throw new Error("e2e runs only against the local stack");

const run = Date.now().toString(36);
const client = () => createClient(API, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const PW = `Test-${run}-Passwort!`;
async function signIn(email: string) {
  const sb = client();
  const b = liveBackend(sb);
  await b.signUp(email, PW);
  return { sb, b };
}

const p1 = await signIn(`eltern1-${run}@familyos.test`);
assert.equal(await p1.b.loadFamily(), null, "new account has no family");
await p1.b.createFamily("Familie E2E", "Erwachsene Eins");
const fam = await p1.b.loadFamily();
assert.ok(fam && fam.myId, "family and own person visible after create");
const mia = await p1.b.addChild(fam!.familyId, "Kind Alpha");
await p1.b.addChild(fam!.familyId, "Kind Beta");
await p1.b.renamePerson(mia, "Kind Alpha Neu");
await p1.b.renameFamily(fam!.familyId, "Familie E2E Neu");
await assert.rejects(p1.b.createFamily("Zweite", "X"), /schon zu einer Familie/, "no second family");
const token = await p1.b.createInvite(fam!.familyId);
assert.match(token, /^[A-Za-z0-9_-]{32}$/);

const p2 = await signIn(`eltern2-${run}@familyos.test`);
assert.equal(await p2.b.acceptInvite(token, "Erwachsene Zwei"), fam!.familyId);
const seen = await p2.b.loadFamily();
assert.equal(seen?.familyName, "Familie E2E Neu");
assert.deepEqual(seen?.children.map(c => c.name).sort(), ["Kind Alpha Neu", "Kind Beta"]);

const stranger = await signIn(`fremd-${run}@familyos.test`);
await assert.rejects(stranger.b.acceptInvite(token, "Zu spät"), /Einladung/, "invite is single use");
assert.equal(await stranger.b.loadFamily(), null);
await assert.rejects(stranger.b.addChild(fam!.familyId, "Eindringling"), /Berechtigung/);
const leak = await stranger.sb.from("persons").select("id");
assert.equal(leak.error, null);
assert.equal(leak.data?.length, 0, "RLS: stranger sees no persons");

// Returning parent signs in with the password; wrong password and duplicate sign-up give clear messages.
const again = liveBackend(client());
await assert.rejects(again.signIn(`eltern1-${run}@familyos.test`, "falsch-falsch"), /stimmen nicht/);
await assert.rejects(again.signUp(`eltern1-${run}@familyos.test`, PW), /schon ein Konto|stimmen nicht/);
await again.signIn(`eltern1-${run}@familyos.test`, PW);
assert.equal((await again.loadFamily())?.familyName, "Familie E2E Neu", "returning parent sees the family");

// Child device pairing through the server logic (runs with the local service key, like the Vercel route).
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SERVICE) throw new Error("SUPABASE_SERVICE_ROLE_KEY missing");
const admin = createClient(API, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const kids = (await p1.b.loadFamily())!.children;
const alpha = kids.find(k => k.name === "Kind Alpha Neu")!;
const { data: pairCode, error: pairErr } = await p1.sb.rpc("create_child_pairing_code", { p_child: alpha.id });
assert.equal(pairErr, null);
assert.equal((await redeemPairing(admin, API, KEY, { code: "x".repeat(32) })).ok, false, "unknown code");
const paired = await redeemPairing(admin, API, KEY, { code: pairCode, label: "iPad" });
assert.ok(paired.ok, JSON.stringify(paired));
assert.equal(paired.ok && paired.childName, "Kind Alpha Neu");
assert.equal((await redeemPairing(admin, API, KEY, { code: pairCode })).ok, false, "single use");
const device = client();
if (paired.ok) await device.auth.setSession({ access_token: paired.accessToken, refresh_token: paired.refreshToken });
const { data: childView } = await device.rpc("my_family");
assert.equal((childView as { is_me: boolean; display_name: string }[]).find(r => r.is_me)?.display_name, "Kind Alpha Neu", "device acts as the child");
const { data: t1 } = await p1.sb.rpc("add_task", { p_child: alpha.id, p_title: "Mathe S. 42", p_due_on: null });
await p1.sb.rpc("add_task", { p_child: kids.find(k => k.name === "Kind Beta")!.id, p_title: "Nur für Beta", p_due_on: null });
const { data: seenTasks } = await device.from("tasks").select("title");
assert.deepEqual(seenTasks?.map(t => t.title), ["Mathe S. 42"], "child sees only its own task");
assert.equal((await device.rpc("set_task_done", { p_task: t1, p_done: true })).error, null, "child ticks its task off");
assert.ok((await device.rpc("add_task", { p_child: alpha.id, p_title: "x", p_due_on: null })).error, "child cannot add tasks");
const { data: devices } = await p2.sb.from("child_devices").select("id, label");
assert.deepEqual(devices?.map(d => d.label), ["iPad"], "partner sees the paired device");
assert.equal((await p2.sb.rpc("revoke_child_device", { p_device: devices![0].id })).error, null);
const { data: afterRevoke } = await device.from("tasks").select("title");
assert.deepEqual(afterRevoke, [], "revoked device sees nothing");

const anon = client();
const anonCall = await anon.rpc("my_family");
assert.ok(anonCall.error, "anon cannot call RPCs");

console.log("e2e setup ok: child device pairing + revoke, email+password sign-up/sign-in, create family, children, rename, invite, accept, isolation");
