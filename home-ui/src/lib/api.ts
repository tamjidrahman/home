import { ConnectionError } from "./connection.ts";
import type { HomeData, Kind } from "./home.ts";

// Same origin, so the sign-in covers these calls too.
async function request(path: string, method = "GET") {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: { "X-Home-Request": "1" },
      redirect: "manual",
      cache: "no-store",
      // Gives up on a hung request so that the next read can start.
      signal: AbortSignal.timeout(method === "GET" ? 8000 : 20_000),
    });
  } catch {
    throw new ConnectionError("The home server is not answering", "house");
  }

  // Once the sign-in ends, Authentik answers with a redirect to its own page.
  if (res.type === "opaqueredirect") {
    throw new ConnectionError("Your sign-in has ended", "out");
  }
  if (res.status === 401) {
    throw new ConnectionError("The home server did not accept your sign-in", "out");
  }
  if (!res.ok) {
    const detail = String(await res.json().then((body) => body.detail, () => ""));
    // The API's own words for what Home Assistant did.
    const fault = detail.includes("refused the server's token")
      ? "token"
      : detail.startsWith("Home Assistant") ? "ha" : "house";
    throw new ConnectionError(detail || "The home server failed to answer", fault);
  }
  try {
    return await res.json();
  } catch {
    throw new ConnectionError("The home server failed to answer", "house");
  }
}

export function fetchHome(): Promise<HomeData> {
  return request("home");
}

export function invokeCommand(
  kind: Kind,
  command: string,
  names: string[],
  params: Record<string, string | number | boolean | string[]> = {}
) {
  const query = new URLSearchParams();

  // Repeated, not comma-joined: FastAPI reads list parameters that way.
  for (const name of names) query.append(kind, name);
  for (const [key, value] of Object.entries(params)) {
    for (const v of Array.isArray(value) ? value : [value]) query.append(key, String(v));
  }

  return request(`${kind}/${command}?${query}`, "POST");
}
