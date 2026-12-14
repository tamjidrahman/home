import { cap } from "./format.ts";

export class ConnectionError extends Error {
  signedOut: boolean;

  constructor(message: string, signedOut = false) {
    super(message);
    this.signedOut = signedOut;
  }
}

export type Connection =
  | { state: "connecting" | "ok" }
  | { state: "down" | "partial"; title: string; detail: string; signedOut: boolean };

/**
 * One verdict from the latest answer for each device type: absent while none
 * has come, null for a good reply. "ok" takes a good reply from every type.
 */
export function describeConnection(
  types: string[],
  errors: Record<string, ConnectionError | null>
): Connection {
  const failed = types.filter((t) => errors[t]);
  if (!failed.length) {
    return { state: types.every((t) => t in errors) ? "ok" : "connecting" };
  }

  const problems = failed.map((t) => errors[t] as ConnectionError);
  const signedOut = problems.some((p) => p.signedOut);
  const detail = (problems.find((p) => p.signedOut) ?? problems[0]).message;

  if (signedOut || failed.length === types.length) {
    return { state: "down", title: "Cannot connect", detail, signedOut };
  }
  return {
    state: "partial",
    title: `No answer for ${failed.map((t) => cap(t).toLowerCase()).join(", ")}`,
    detail,
    signedOut,
  };
}
