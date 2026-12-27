// Serves home.basha.cloud: the basha app, and its only way to the home API. In the house
// it needs no sign-in. Where Authentik's forward auth is in front, it passes on the
// signed assertion the API checks.
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, relative, sep } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

// The gateway's own /outpost.goauthentik.io/sign_out crashes on Authentik 2025.10 and
// leaves the person signed in, so Authentik's logout flow is used. It ends the
// Authentik session, for every app behind it.
const SIGN_OUT = "https://sso.tamjid.io/if/flow/default-invalidation-flow/";

const TYPES = {
  ".css": "text/css", ".html": "text/html; charset=utf-8", ".ico": "image/x-icon", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".txt": "text/plain",
  ".webmanifest": "application/manifest+json",
};
const PACKED = new Set([".css", ".html", ".js", ".json", ".svg", ".ttf"]);

const SAFETY = {
  "content-security-policy":
    "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; " +
    "img-src 'self' data: https://homeassistant.basha.cloud https://*.scdn.co https://*.spotifycdn.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "referrer-policy": "same-origin",
  "x-content-type-options": "nosniff",
};

// With credentials: the sign-in in front of the page would turn away a bare request.
const HEAD =
  '<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials"/>' +
  '<link rel="apple-touch-icon" href="/icon-192.png"/>' +
  '<meta name="apple-mobile-web-app-capable" content="yes"/><meta name="apple-mobile-web-app-title" content="basha"/>' +
  '<meta name="theme-color" content="#FAFAF8" media="(prefers-color-scheme: light)"/>' +
  '<meta name="theme-color" content="#1D1D1C" media="(prefers-color-scheme: dark)"/>';

/** Every file by its address. Read once, so a request can only name one that is here. */
function load(folders) {
  const files = new Map();
  for (const folder of folders) {
    for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const path = join(entry.parentPath, entry.name);
      const address = `/${relative(folder, path).split(sep).join("/")}`;
      const kind = extname(path);
      let body = readFileSync(path);
      if (address === "/index.html") body = Buffer.from(body.toString().replace("</head>", `${HEAD}</head>`));
      files.set(address, {
        body,
        packed: PACKED.has(kind) ? gzipSync(body) : null,
        type: TYPES[kind] ?? "application/octet-stream",
        // These have their content's hash in their names.
        cache: /^\/(_expo\/static|assets)\//.test(address) ? "public, max-age=31536000, immutable" : "no-cache",
      });
    }
  }
  return files;
}

function sendJson(res, status, value) {
  res.writeHead(status, { ...SAFETY, "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(value));
}

/** The name in the sign-in, to show and nothing more: the API is what checks the signature. */
function whoami(assertion) {
  try {
    const claims = JSON.parse(Buffer.from(assertion.split(".")[1], "base64url").toString());
    return claims.name || claims.preferred_username || null;
  } catch {
    return null;
  }
}

// Claude may take several steps over one request.
const waitFor = (path) => (path === "/api/music/ask" ? 45_000 : 20_000);

// Only a spoken request has a body: 20 seconds of sound, and some to spare.
const MOST_BYTES = 1_000_000;

/** What was sent with a request, or null when it is more than any recording should be. */
async function read(req) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size <= MOST_BYTES) parts.push(part);
  }
  return size > MOST_BYTES ? null : Buffer.concat(parts);
}

async function forward(req, res, api, houseNames) {
  // Another site open in someone's browser can post a form here, but cannot add a header.
  if (req.method !== "GET" && !req.headers["x-home-request"]) {
    return sendJson(res, 403, { detail: "Not sent by the home page" });
  }
  if (Number(req.headers["content-length"]) > MOST_BYTES) {
    // Not read, so the connection can't be used again.
    res.setHeader("connection", "close");
    return sendJson(res, 413, { detail: "That recording is too long" });
  }
  let body;
  try {
    body = await read(req);
  } catch {
    return res.destroy();
  }
  if (!body) return sendJson(res, 413, { detail: "That recording is too long" });
  const assertion = req.headers["x-authentik-jwt"];
  // Another site can point its own name at this server, and its pages could then read the
  // answers. The API takes this header in place of a sign-in, so only the house's names get it.
  const house = houseNames.includes((req.headers.host ?? "").toLowerCase());
  let reply;
  try {
    // Joined onto the API's address as text: resolving it as a URL would let a path pick the host.
    reply = await fetch(`${api}/${req.url.slice("/api/".length)}`, {
      method: req.method,
      headers: {
        ...(assertion && { "X-authentik-jwt": assertion }),
        ...(house && { "X-Home-Request": "1" }),
        ...(body.length && { "content-type": req.headers["content-type"] ?? "application/octet-stream" }),
      },
      body: body.length ? body : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(waitFor(req.url.split("?")[0])),
    });
  } catch {
    return sendJson(res, 502, { detail: "The home server is not answering" });
  }
  // No copy of what the devices said is kept anywhere.
  res.writeHead(reply.status, { ...SAFETY, "content-type": reply.headers.get("content-type") ?? "text/plain", "cache-control": "no-store" });
  if (!reply.body) return res.end();
  Readable.fromWeb(reply.body).on("error", () => res.destroy()).pipe(res);
}

export function createPage({ api, folders, houseNames = [] }) {
  const files = load(folders);
  return createServer((req, res) => {
    const path = req.url.split("?")[0];
    if (!["GET", "HEAD", "POST"].includes(req.method)) return sendJson(res, 405, { detail: "Method not allowed" });
    if (path.startsWith("/api/")) return void forward(req, res, api, houseNames);
    if (req.method === "POST") return sendJson(res, 405, { detail: "Method not allowed" });
    if (path === "/sign-out") {
      res.writeHead(302, { location: SIGN_OUT, "cache-control": "no-store" });
      return res.end();
    }
    if (path === "/whoami") return sendJson(res, 200, { name: whoami(req.headers["x-authentik-jwt"] ?? "") });

    // The app draws its own addresses, such as /music. A name with a dot is a missing file.
    const file = files.get(path) ?? (path.includes(".") ? null : files.get("/index.html"));
    if (!file) return sendJson(res, 404, { detail: "Not found" });
    const packed = file.packed && /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");
    const body = packed ? file.packed : file.body;
    res.writeHead(200, {
      ...SAFETY,
      "content-type": file.type,
      "content-length": body.length,
      "cache-control": file.cache,
      ...(file.packed && { vary: "Accept-Encoding" }),
      ...(packed && { "content-encoding": "gzip" }),
    });
    res.end(req.method === "HEAD" ? undefined : body);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = fileURLToPath(new URL(".", import.meta.url));
  const page = createPage({
    api: process.env.API_URL ?? "https://api.basha.cloud",
    folders: [join(here, "web"), join(here, "public")],
    houseNames: (process.env.HOUSE_NAMES ?? "").split(",").filter(Boolean),
  });
  page.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? "0.0.0.0");
  for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => process.exit(0));
}
