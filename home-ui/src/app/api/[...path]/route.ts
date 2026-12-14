// The page's only way to the home API. It runs behind Authentik's forward auth
// with the page, and passes on the signed assertion the API checks.
const API_URL = process.env.API_URL ?? "https://api.basha.cloud";

async function forward(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  // Another site can post a form here with the sign-in cookie, but cannot add a header.
  if (request.method !== "GET" && !request.headers.has("x-home-request")) {
    return Response.json({ detail: "Not sent by the home page" }, { status: 403 });
  }

  const { path } = await params;
  // Joined onto the API's address as text: resolving it as a URL would let a path pick the host.
  const url = `${API_URL}/${path.map(encodeURIComponent).join("/")}${new URL(request.url).search}`;
  const assertion = request.headers.get("x-authentik-jwt");

  try {
    const reply = await fetch(url, {
      method: request.method,
      headers: assertion ? { "X-authentik-jwt": assertion } : {},
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    return new Response(reply.body, {
      status: reply.status,
      headers: {
        "content-type": reply.headers.get("content-type") ?? "text/plain",
        // No copy of what the devices said is kept anywhere.
        "cache-control": "no-store",
      },
    });
  } catch {
    return Response.json({ detail: "The home server is not answering" }, { status: 502 });
  }
}

export { forward as GET, forward as POST };
