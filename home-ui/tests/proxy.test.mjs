import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";

// A stand-in home API that records what reached it.
const seen = [];
const api = createServer((req, res) => {
  seen.push({ method: req.method, url: req.url, headers: req.headers });
  res.writeHead(200, { "content-type": "application/json" });
  res.end('{"ok":true}');
});
let route;

before(async () => {
  await new Promise((done) => api.listen(0, "127.0.0.1", done));
  process.env.API_URL = `http://127.0.0.1:${api.address().port}`;
  route = await import("../src/app/api/[...path]/route.ts");
});
after(() => api.close());

const params = (...path) => ({ params: Promise.resolve({ path }) });
const from = (url, init) => new Request(`https://home.example${url}`, init);

// Intent: the API accepts only a signed-in request, so the sign-in's assertion must reach it.
test("passes the sign-in assertion and nothing else of the browser's", async () => {
  const reply = await route.GET(
    from("/api/light/status?light=office", {
      headers: { "X-authentik-jwt": "signed", Cookie: "session=1", Authorization: "Bearer x" },
    }),
    params("light", "status")
  );

  assert.equal(reply.status, 200);
  const sent = seen.at(-1);
  assert.equal(sent.url, "/light/status?light=office");
  assert.equal(sent.headers["x-authentik-jwt"], "signed");
  assert.equal(sent.headers.cookie, undefined);
  assert.equal(sent.headers.authorization, undefined);
});

// Intent: only the signed-in page may control the home, not another site using its cookie.
test("refuses a command that did not come from the page's own script", async () => {
  const before = seen.length;

  const reply = await route.POST(from("/api/door/unlock", { method: "POST" }), params("door", "unlock"));

  assert.equal(reply.status, 403);
  assert.equal(seen.length, before);
});

test("a path cannot send the assertion to another host", async () => {
  await route.GET(from("/api/x", { headers: { "X-authentik-jwt": "signed" } }), params("", "elsewhere.example", "x"));

  assert.equal(seen.at(-1).url, "//elsewhere.example/x");
});

// Intent: nothing stores what the devices said.
test("an answer is marked not to be stored", async () => {
  const reply = await route.GET(from("/api/home", { headers: { "X-authentik-jwt": "signed" } }), params("home"));

  assert.equal(reply.headers.get("cache-control"), "no-store");
});
