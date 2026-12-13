import assert from "node:assert/strict";
import { test } from "node:test";

import { ConnectionError, describeConnection } from "../src/lib/connection.ts";

const TYPES = ["light", "speaker"];

// Intent: "a plain warning when it cannot connect", never "All systems ok" without a good reply.
test("ok only after every type has answered well", () => {
  assert.equal(describeConnection(TYPES, {}).state, "connecting");
  assert.equal(describeConnection(TYPES, { light: null }).state, "connecting");
  assert.equal(describeConnection(TYPES, { light: null, speaker: null }).state, "ok");
});

test("every type failing says it cannot connect, with the reason", () => {
  const refused = new ConnectionError("Home Assistant refused the server's token");

  assert.deepEqual(describeConnection(TYPES, { light: refused, speaker: refused }), {
    state: "down",
    title: "Cannot connect",
    detail: "Home Assistant refused the server's token",
    signedOut: false,
  });
});

test("one type failing is named", () => {
  const lost = new ConnectionError("Home Assistant answered 404");

  const verdict = describeConnection(TYPES, { light: null, speaker: lost });

  assert.equal(verdict.state, "partial");
  assert.equal(verdict.title, "No answer for speaker");
});

test("an ended sign-in is down and offers to sign in, even beside good replies", () => {
  const ended = new ConnectionError("Your sign-in has ended", true);

  const verdict = describeConnection(TYPES, { light: null, speaker: ended });

  assert.equal(verdict.state, "down");
  assert.equal(verdict.signedOut, true);
});
