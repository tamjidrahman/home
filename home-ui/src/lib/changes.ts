// A tap shows its result at once. Each one is held over the readings until the
// home agrees, and dropped straight away if the command fails.
import type { HomeData, Kind } from "./home.ts";

export type Change = {
  id: number;
  // Which control asked, for where to say "Didn't change".
  control: string;
  kind: Kind;
  names: string[];
  set: Record<string, string | number | boolean>;
  // When Home Assistant accepted the command.
  doneAt?: number;
};

// Some devices report a change a few seconds after accepting it.
export const HOLD_MS = 5000;

export function withChanges(home: HomeData, changes: Change[]): HomeData {
  return changes.reduce((view, { kind, names, set }) => {
    const devices: Record<string, object> = { ...view[kind] };
    for (const name of names) if (devices[name]) devices[name] = { ...devices[name], ...set };
    return { ...view, [kind]: devices };
  }, home);
}

function agrees(home: HomeData, { kind, names, set }: Change) {
  return names.every((name) => {
    const device = home[kind][name] as Record<string, unknown> | undefined;
    return Object.entries(set).every(([key, value]) =>
      // Lamps round a brightness to steps of their own.
      key === "brightness"
        ? Math.abs(Number(device?.[key] ?? 0) - Number(value)) <= 3
        : device?.[key] === value
    );
  });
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
