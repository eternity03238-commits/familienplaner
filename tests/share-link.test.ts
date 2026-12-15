import test from "node:test";
import assert from "node:assert/strict";
import { readShareToken, shareLink } from "../apps/web/lib/live/share-client.ts";

test("share links keep the token in the fragment and read it back", () => {
  const link = shareLink("https://x.example", "abcDEF123_-abcDEF123_-xyz");
  assert.ok(link.startsWith("https://x.example/begleiten/#freigabe="));
  assert.equal(readShareToken(new URL(link).hash), "abcDEF123_-abcDEF123_-xyz");
  assert.equal(readShareToken("#freigabe=short"), null);
  assert.equal(readShareToken("#einladung=abcDEF123_-abcDEF123_-xyz"), null);
});
