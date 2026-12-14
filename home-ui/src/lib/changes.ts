// A tap shows its result at once. Each one is held over the readings until the
// home agrees, and dropped straight away if the command fails.
import type { HomeData, Kind } from "./home.ts";

export type Change = {
  id: number;
  kind: Kind;
  name: string;
  set: Record<string, string | number | boolean>;
  // When Home Assistant accepted the command.
  doneAt?: number;
};

// Some devices report a change a few seconds after accepting it.
export const HOLD_MS = 5000;

// A newer press speaks for each setting it names, whichever control made the
// older one. Left in place, the older one would disagree with every reading.
export function hold(held: Change[], next: Change[]): Change[] {
  const kept = held.flatMap((old) => {
    const newer = next.filter((n) => n.kind === old.kind && n.name === old.name);
    const set = { ...old.set };
    for (const n of newer) for (const key of Object.keys(n.set)) delete set[key];
    // A light's level goes with its power.
    if (newer.some((n) => "status" in n.set)) delete set.brightness;
    return Object.keys(set).length ? [{ ...old, set }] : [];
  });
  return [...kept, ...next];
}

export function withChanges(home: HomeData, changes: Change[]): HomeData {
  return changes.reduce((view, { kind, name, set }) => {
    const devices: Record<string, object> = { ...view[kind] };
    if (devices[name]) devices[name] = { ...devices[name], ...set };
    return { ...view, [kind]: devices };
  }, home);
}

function agrees(home: HomeData, { kind, name, set }: Change) {
  const device = home[kind][name] as Record<string, unknown> | undefined;
  return Object.entries(set).every(([key, value]) =>
    // Lamps round a brightness to steps of their own.
    key === "brightness"
      ? Math.abs(Number(device?.[key] ?? 0) - Number(value)) <= 3
      : device?.[key] === value
  );
}

/** The changes still to hold over a reading that was asked for at `readAt`. */
export function settle(changes: Change[], home: HomeData, readAt: number): Change[] {
  return changes.filter(
    (change) =>
      // A read asked for before the command was accepted says nothing about it.
      change.doneAt === undefined || readAt < change.doneAt ||
      !(agrees(home, change) || readAt - change.doneAt >= HOLD_MS)
  );
}
