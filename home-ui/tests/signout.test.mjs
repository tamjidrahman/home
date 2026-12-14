import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "../src/app/sign-out/route.ts";

// Intent: Sign out ends the Authentik session, so the next visit asks to sign in.
test("sign out goes to the house's Authentik logout flow", () => {
  delete process.env.SIGN_OUT_URL;

  const reply = GET();

  assert.equal(reply.status, 302);
  assert.equal(reply.headers.get("location"), "https://sso.tamjid.io/if/flow/default-invalidation-flow/");
});
