import test from "node:test";
import assert from "node:assert/strict";
import { explain, inviteLink, readInviteToken, previewBackend } from "../apps/web/lib/setup/backend.ts";
import { supabaseConfig } from "../apps/web/lib/supabase/browser.ts";

test("errors become short German next steps, server text is never shown", () => {
  assert.match(explain({ status: 429, message: "email rate limit exceeded" }), /zu viele Codes/);
  assert.match(explain({ code: "invalid_credentials", message: "Invalid login credentials" }), /Passwort stimmen nicht/);
  assert.match(explain({ code: "user_already_exists" }), /schon ein Konto/);
  assert.match(explain({ code: "weak_password" }), /mindestens 8/);
  assert.match(explain({ code: "confirmation_required" }), /Confirm email/);
  assert.match(explain({ code: "22023", message: "Invite is not valid" }), /Einladung/);
  assert.match(explain({ code: "23505" }), /schon zu einer Familie/);
  assert.match(explain({ code: "42501" }), /Berechtigung/);
  const other = explain({ message: "relation public.secret does not exist" });
  assert.ok(!other.includes("secret"), "internal details are not leaked");
});

test("invite token travels in the URL fragment and is parsed strictly", () => {
  const link = inviteLink("https://familyos.example", "", "AbC_def-123456789012345678901234");
  assert.equal(link, "https://familyos.example/einrichten/#einladung=AbC_def-123456789012345678901234");
  assert.equal(readInviteToken(new URL(link).hash), "AbC_def-123456789012345678901234");
  assert.equal(readInviteToken("#einladung=<script>"), null);
  assert.equal(readInviteToken("#einladung=short"), null);
  assert.equal(readInviteToken(""), null);
});

test("browser config: missing values mean preview; secret keys are refused", () => {
  assert.equal(supabaseConfig({ url: undefined, key: undefined }), null);
  assert.deepEqual(supabaseConfig({ url: "https://abcdefghijklmnopqrst.supabase.co", key: "sb_publishable_x" }), { url: "https://abcdefghijklmnopqrst.supabase.co", key: "sb_publishable_x" });
  assert.throws(() => supabaseConfig({ url: "https://abcdefghijklmnopqrst.supabase.co", key: "sb_secret_abc" }), /secret/);
  assert.deepEqual(supabaseConfig({ url: ' "https://abcdefghijklmnopqrst.supabase.co/" ', key: " 'sb_publishable_x' " }),
    { url: "https://abcdefghijklmnopqrst.supabase.co", key: "sb_publishable_x" }, "pasted quotes, spaces and trailing slash are tolerated");
  assert.throws(() => supabaseConfig({ url: "http://evil.example", key: "k" }), /supabase\.co/);
  const jwt = (role: string) => `x.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.y`;
  assert.ok(supabaseConfig({ url: "https://abcdefghijklmnopqrst.supabase.co", key: jwt("anon") }));
  assert.throws(() => supabaseConfig({ url: "https://abcdefghijklmnopqrst.supabase.co", key: jwt("service" + "_role") }), /secret/);
});

test("preview backend never needs a network", async () => {
  const b = previewBackend();
  assert.equal(b.mode, "preview");
  assert.equal(await b.loadFamily(), null);
  assert.equal(await b.createFamily("A", "B"), "preview-family");
});

test("Google sign-in return: code accepted strictly, errors become German next steps", async () => {
  const { readOAuthReturn } = await import("../apps/web/lib/setup/backend.ts");
  assert.deepEqual(readOAuthReturn("?code=abc123-DEF_456"), { code: "abc123-DEF_456" });
  assert.equal(readOAuthReturn("?code=<script>"), null);
  assert.match((readOAuthReturn("?error=access_denied&error_description=x") as { error: string }).error, /abgebrochen/);
  assert.match((readOAuthReturn("?error=server_error") as { error: string }).error, /nicht geklappt/);
  assert.equal(readOAuthReturn(""), null);
  assert.match(explain({ code: "provider_disabled" }), /Google ist in Supabase/);
});

test("Google sign-in checks the Supabase provider switch first (no raw JSON error page)", async () => {
  const { googleEnabled } = await import("../apps/web/lib/setup/backend.ts");
  const sb = { supabaseUrl: "https://abcdefghijklmnopqrst.supabase.co", supabaseKey: "sb_publishable_x" } as never;
  let asked = "";
  const fake = (body: unknown, ok = true) => (async (url: string) => { asked = url; return { ok, json: async () => body }; }) as unknown as typeof fetch;
  assert.equal(await googleEnabled(sb, fake({ external: { google: true } })), true);
  assert.equal(asked, "https://abcdefghijklmnopqrst.supabase.co/auth/v1/settings");
  assert.equal(await googleEnabled(sb, fake({ external: { google: false } })), false);
  assert.equal(await googleEnabled(sb, fake({}, false)), null, "unknown on errors: then the normal flow decides");
});

test("push settings check names the problem without revealing values", async () => {
  const { normaliseVapid, vapidProblems } = await import("../apps/web/lib/push/vapid.ts");
  const pub = "B" + "A".repeat(86), priv = "x".repeat(43);
  assert.deepEqual(vapidProblems(undefined, undefined, "c"), ["VAPID_PUBLIC_KEY fehlt", "VAPID_PRIVATE_KEY fehlt"]);
  assert.deepEqual(vapidProblems(priv, pub, "c"), ["VAPID_PUBLIC_KEY und VAPID_PRIVATE_KEY sind vertauscht"]);
  const odd = vapidProblems(pub + "zzz", priv, "");
  assert.match(odd[0], /90 statt 87/);
  assert.match(odd[1], /CRON_SECRET fehlt/);
  assert.ok(!odd.join(" ").includes(pub), "never echoes a value");
  // tolerant: spaces, line breaks, quotes, standard base64 with padding
  const k = normaliseVapid(` "${pub.slice(0, 40)}\n${pub.slice(40)}" `, priv.replace(/x/g, "+") + "=");
  assert.equal(k?.publicKey, pub);
  assert.equal(k?.privateKey, "-".repeat(43));
});
