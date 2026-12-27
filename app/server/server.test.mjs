import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createPage } from "./server.mjs";

// A stand-in home API that records what reached it.
const seen = [];
const api = createServer(async (req, res) => {
  const parts = [];
  for await (const part of req) parts.push(part);
  seen.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(parts) });
  res.writeHead(req.url === "/refused" ? 401 : 200, { "content-type": "application/json" });
  res.end('{"ok":true}');
});
let page;
let at;

before(async () => {
  await new Promise((done) => api.listen(0, "127.0.0.1", done));
  const web = mkdtempSync(join(tmpdir(), "page-"));
  writeFileSync(join(web, "index.html"), "<html><head></head><body>app</body></html>");
  mkdirSync(join(web, "_expo/static"), { recursive: true });
  writeFileSync(join(web, "_expo/static/a.js"), "1");
  page = createPage({ api: `http://127.0.0.1:${api.address().port}`, folders: [web], houseNames: ["home.house.test"] });
  await new Promise((done) => page.listen(0, "127.0.0.1", done));
  at = `http://127.0.0.1:${page.address().port}`;
});
after(() => {
  api.close();
  page.close();
});

/** Sends the path as it is written: fetch would tidy it first. */
const raw = (path, headers = {}) =>
  new Promise((done, fail) => {
    request({ host: "127.0.0.1", port: page.address().port, path, headers }, (res) => {
      let body = "";
      res.on("data", (part) => (body += part)).on("end", () => done({ status: res.statusCode, body }));
    })
      .on("error", fail)
      .end();
  });

// Intent: the API accepts only a signed-in request, so the sign-in's assertion must reach it.
test("passes the sign-in assertion and nothing else of the browser's", async () => {
  const reply = await fetch(`${at}/api/light/status?light=office&light=kitchen`, {
    headers: { "X-authentik-jwt": "signed", Cookie: "session=1", Authorization: "Bearer x" },
  });

  assert.equal(reply.status, 200);
  const sent = seen.at(-1);
  assert.equal(sent.url, "/light/status?light=office&light=kitchen");
  assert.equal(sent.headers["x-authentik-jwt"], "signed");
  assert.equal(sent.headers.cookie, undefined);
  assert.equal(sent.headers.authorization, undefined);
});

// Intent: only the signed-in page may control the home, not another site using its cookie.
test("refuses a command that did not come from the page's own script", async () => {
  const count = seen.length;

  const reply = await fetch(`${at}/api/door/unlock`, { method: "POST" });

  assert.equal(reply.status, 403);
  assert.equal(seen.length, count);
});

// Intent: the API takes this header in place of a sign-in, so only the house may cause it.
test("tells the API of the house only by the house's own name", async () => {
  await raw("/api/home", { Host: "home.house.test" });
  assert.equal(seen.at(-1).headers["x-home-request"], "1");

  for (const Host of ["elsewhere.test", "home.house.test.elsewhere.test", "192.168.50.232:3000"]) {
    await raw("/api/home", { Host, "X-Forwarded-Host": "home.house.test", "X-Home-Request": "1" });
    assert.equal(seen.at(-1).headers["x-home-request"], undefined, Host);
  }
});

test("passes on a command from the page", async () => {
  const reply = await fetch(`${at}/api/light/on?light=office`, { method: "POST", headers: { "X-Home-Request": "1" } });

  assert.equal(reply.status, 200);
  assert.equal(seen.at(-1).method, "POST");
});

test("a path cannot send the assertion to another host", async () => {
  await raw("/api//elsewhere.example/x", { "X-authentik-jwt": "signed" });
  assert.equal(seen.at(-1).url, "//elsewhere.example/x");
  await raw("/api/@elsewhere.example/x", { "X-authentik-jwt": "signed" });
  assert.equal(seen.at(-1).url, "/@elsewhere.example/x");
});

// Intent: nothing stores what the devices said.
test("an answer keeps its status and is marked not to be stored", async () => {
  const reply = await fetch(`${at}/api/refused`);

  assert.equal(reply.status, 401);
  assert.equal(reply.headers.get("cache-control"), "no-store");
});

test("says when the API is not answering", async () => {
  const lone = createPage({ api: "http://127.0.0.1:1", folders: [] });
  await new Promise((done) => lone.listen(0, "127.0.0.1", done));

  const reply = await fetch(`http://127.0.0.1:${lone.address().port}/api/home`);
  lone.close();

  assert.equal(reply.status, 502);
  assert.equal((await reply.json()).detail, "The home server is not answering");
});

// Intent: Sign out ends the Authentik session, so the next visit asks to sign in.
test("sign out goes to the house's Authentik logout flow", async () => {
  const reply = await fetch(`${at}/sign-out`, { redirect: "manual" });

  assert.equal(reply.status, 302);
  assert.equal(reply.headers.get("location"), "https://sso.tamjid.io/if/flow/default-invalidation-flow/");
});

test("names who is signed in, and nobody when there is no sign-in", async () => {
  const jwt = `x.${Buffer.from(JSON.stringify({ name: "Zoë" })).toString("base64url")}.x`;

  assert.deepEqual(await (await fetch(`${at}/whoami`, { headers: { "X-authentik-jwt": jwt } })).json(), { name: "Zoë" });
  assert.deepEqual(await (await fetch(`${at}/whoami`)).json(), { name: null });
});

test("serves the app at its own addresses, always fresh, and its hashed files to keep", async () => {
  const reply = await fetch(`${at}/music`);
  assert.match(await reply.text(), /manifest\.webmanifest.*app/);
  assert.equal(reply.headers.get("cache-control"), "no-cache");
  assert.match((await fetch(`${at}/_expo/static/a.js`)).headers.get("cache-control"), /immutable/);
  assert.equal((await fetch(`${at}/_expo/static/gone.js`)).status, 404);
});

test("serves nothing from outside its folders", async () => {
  assert.equal((await raw("/../server.mjs")).status, 404);
  assert.equal((await raw("/%2e%2e/server.mjs")).status, 404);
});

test("passes a recording on as it is", async () => {
  const recording = Buffer.from([0, 255, 13, 10, 128]);

  const reply = await fetch(`${at}/api/music/ask?speaker=office`, {
    method: "POST",
    headers: { "x-home-request": "1", "content-type": "audio/wav" },
    body: recording,
  });

  assert.equal(reply.status, 200);
  assert.deepEqual(seen.at(-1).body, recording);
  assert.equal(seen.at(-1).headers["content-type"], "audio/wav");
});

// Intent: nobody can fill the page server's memory.
test("refuses more than a recording, whether or not it says how long it is", async () => {
  const before = seen.length;
  const tooMuch = new Uint8Array(1_000_001);
  const options = { method: "POST", headers: { "x-home-request": "1" } };

  const said = await fetch(`${at}/api/music/ask`, { ...options, body: tooMuch }).catch(() => null);
  const unsaid = await fetch(`${at}/api/music/ask`, { ...options, body: new Blob([tooMuch]).stream(), duplex: "half" });

  // A refusal before it is all sent may close the connection first.
  if (said) assert.equal(said.status, 413);
  assert.equal(unsaid.status, 413);
  assert.equal(seen.length, before);
});
