import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { fetchHome } from "../src/lib/api.ts";
import { ConnectionError, describeConnection } from "../src/lib/connection.ts";

const start = 1_000_000;
const link = (over) => ({ since: start, goodAt: null, error: null, ...over });
const refused = new ConnectionError("Home Assistant refused the server's token", "token");

// Intent: a page that cannot connect says so, never all is well without a fresh answer.
test("ok only while a good answer is fresh", () => {
  assert.equal(describeConnection(link(), start + 100), "connecting");
  assert.equal(describeConnection(link(), start + 6000), "house");
  assert.equal(describeConnection(link({ goodAt: start }), start + 1000), "ok");
  assert.equal(describeConnection(link({ goodAt: start }), start + 4500), "checking");
});

// Intent: one failed read is not a warning; silence that lasts names what broke.
test("a fault shows after five seconds without a good answer", () => {
  const failing = link({ goodAt: start, error: refused });

  assert.equal(describeConnection(failing, start + 2100), "checking");
  assert.equal(describeConnection(failing, start + 5000), "token");
});

// Intent: an ended sign-in offers to sign in, with no wait.
test("an ended sign-in shows at once", () => {
  const ended = new ConnectionError("Your sign-in has ended", "out");

  assert.equal(describeConnection(link({ goodAt: start, error: ended }), start + 100), "out");
});

const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));
const answer = (status, body) => (globalThis.fetch = async () => Response.json(body, { status }));

// Intent: the four states name which part broke, from the words the API and the page's server send.
test("each failure is told apart", async () => {
  const cases = [
    [401, { detail: "Sign in first" }, "out"],
    [502, { detail: "The home server is not answering" }, "house"],
    [502, { detail: "Home Assistant is not answering" }, "ha"],
    [502, { detail: "Home Assistant refused the server's token" }, "token"],
  ];
  for (const [status, body, fault] of cases) {
    answer(status, body);
    await assert.rejects(fetchHome(), { fault }, body.detail);
  }
});
