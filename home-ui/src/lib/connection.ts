// What stands between the page and the home: the sign-in ("out"), the way to
// the home server ("house"), Home Assistant ("ha") or its token ("token").
export type Fault = "out" | "house" | "ha" | "token";

export class ConnectionError extends Error {
  fault: Fault;

  constructor(message: string, fault: Fault) {
    super(message);
    this.fault = fault;
  }
}

export type Link = {
  // When silence is counted from: the last good answer, or later if the page
  // only began looking then (first load, or back from being hidden).
  since: number;
  goodAt: number | null;
  error: ConnectionError | null;
};

export type Connection = "connecting" | "ok" | "checking" | Fault;

// One lost read is not an outage, so a fault shows only once silence lasts this long.
export const SILENCE_MS = 5000;
// Reads are 2 seconds apart, so an answer this young means none has been missed.
const FRESH_MS = 4000;

export function describeConnection(link: Link, now: number): Connection {
  // No later read can succeed without a new sign-in, so this one need not wait.
  if (link.error?.fault === "out") return "out";
  if (now - link.since >= SILENCE_MS) return link.error?.fault ?? "house";
  if (link.goodAt === null) return "connecting";
  // A read that has failed since the answer makes it old, however recent.
  return !link.error && now - link.goodAt < FRESH_MS ? "ok" : "checking";
}
