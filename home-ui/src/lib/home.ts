// The home as GET /home reports it, and what the page works out from it.
import { cap } from "./format.ts";

export type Light = { status: string; autolight_status: string; brightness: number | null; automation: string };
export type Speaker = {
  status: string;
  is_muted: boolean | null;
  volume: number | null;
  media_title: string | null;
  media_artist: string | null;
  group: string;
};
export type Thermostat = {
  mode: string;
  temperature: number | null;
  target_temperature: number | null;
  target_temperature_low: number | null;
  target_temperature_high: number | null;
  action: string | null;
};
export type Vacuum = { status: string; rooms: string[] };
export type Door = { state: string; lock_status?: string };

export type HomeData = {
  light: Record<string, Light>;
  speaker: Record<string, Speaker>;
  thermostat: Record<string, Thermostat>;
  vacuum: Record<string, Vacuum>;
  door: Record<string, Door>;
};
export type Kind = keyof HomeData;

// Home Assistant's two words for a device it has no reading from.
export const silent = (state: string) => state === "unavailable" || state === "unknown";

export const percent = (brightness: number | null) => Math.round(((brightness ?? 0) / 255) * 100);
export const rawBrightness = (pct: number) => Math.round((pct / 100) * 255);

/**
 * Who a music command goes to: one speaker for each group, so a group does not
 * skip once per member. The groups that are playing; when none is, the paused
 * ones; otherwise every group.
 */
export function musicTargets(speakers: Record<string, Speaker>) {
  const groups = new Map<string, string[]>();
  for (const [name, speaker] of Object.entries(speakers)) {
    if (silent(speaker.status)) continue;
    groups.set(speaker.group, [...(groups.get(speaker.group) ?? []), name]);
  }
  const all = [...groups.entries()];
  const inState = (state: string) => all.filter(([, members]) => members.some((m) => speakers[m].status === state));
  const playing = inState("playing");
  const paused = inState("paused");
  const chosen = playing.length ? playing : paused.length ? paused : all;
  return {
    playing: playing.length > 0,
    // Home Assistant passes a command on to the leader from any member, so a
    // member stands in for a leader that is not in the device list.
    leaders: chosen.map(([leader, members]) => (members.includes(leader) ? leader : members[0])),
    members: chosen.flatMap(([, members]) => members),
  };
}

export type Silent = { label: string; word: "not answering" | "unavailable" };

/** Every device without a reading, in the page's order. */
export function silentDevices(home: HomeData): Silent[] {
  const found: Silent[] = [];
  const quiet = (label: string) => found.push({ label, word: "not answering" });
  const unread = (label: string) => found.push({ label, word: "unavailable" });
  for (const [name, d] of Object.entries(home.light)) if (silent(d.status)) quiet(`${cap(name)} light`);
  for (const [name, d] of Object.entries(home.speaker)) if (silent(d.status)) quiet(`${cap(name)} speaker`);
  for (const d of Object.values(home.thermostat)) if (silent(d.mode)) quiet("Thermostat");
  for (const d of Object.values(home.vacuum)) if (silent(d.status)) quiet("Vacuum");
  for (const [name, d] of Object.entries(home.door)) {
    if (silent(d.state)) unread(cap(name));
    if (d.lock_status && silent(d.lock_status)) unread(`${cap(name)} lock`);
  }
  return found;
}
