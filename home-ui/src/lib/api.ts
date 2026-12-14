import { ConnectionError } from "./connection";

// Same origin, so the sign-in covers these calls too.
async function request(path: string, method = "GET") {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: { "X-Home-Request": "1" },
      redirect: "manual",
      cache: "no-store",
    });
  } catch {
    throw new ConnectionError("The home server is not answering");
  }

  // Once the sign-in ends, Authentik answers with a redirect to its own page.
  if (res.type === "opaqueredirect") {
    throw new ConnectionError("Your sign-in has ended", true);
  }
  if (res.status === 401) {
    throw new ConnectionError("The home server did not accept your sign-in", true);
  }
  if (!res.ok) {
    const detail = await res.json().then((body) => body.detail, () => null);
    throw new ConnectionError(
      typeof detail === "string" ? detail : "The home server failed to answer"
    );
  }
  return res.json();
}

export async function fetchDeviceStatus(type: string, names?: string[]) {
  const params = names?.length ? `?${type}=${names.join(",")}` : "";
  return request(`${type}/status${params}`);
}

export async function invokeCommand(
  type: string,
  command: string,
  names?: string[],
  params: Record<string, string | number | boolean | string[]> = {}
) {
  const query = new URLSearchParams();

  // Add the device names (e.g., light=living_room,office)
  if (names?.length) {
    query.set(type, names.join(","));
  }

  // Array values become repeated query params (?rooms=A&rooms=B) for
  // FastAPI list[...] params; scalars stay as a single key=value.
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) {
      for (const v of value) query.append(key, String(v));
    } else {
      query.set(key, String(value));
    }
  }

  return request(`${type}/${command}?${query.toString()}`, "POST");
}
export type CommandParam = {
  name: string
  type: "number" | "string" | "boolean"
  default: string | number | boolean | null
  choices?: string[]
  multi?: boolean
}

export type Command = {
  name: string
  params: CommandParam[]
}

export async function fetchDeviceCommands(type: string): Promise<Command[]> {
  return request(`${type}/commands`)
}
