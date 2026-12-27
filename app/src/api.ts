import { accessToken, SignedOutError } from './auth';
import { httpFetch } from './desktop';
import { isPage } from './page';

const API = isPage ? '/api' : process.env.EXPO_PUBLIC_API_URL ?? 'https://api.basha.cloud';
const HOME_ASSISTANT = process.env.EXPO_PUBLIC_HOMEASSISTANT_URL ?? 'https://homeassistant.basha.cloud';
const TIMEOUT_MS = 8000;
// Claude may take several steps over one request.
const ASK_TIMEOUT_MS = 45_000;

// The home as home-api's GET /home reports it.
export type Light = {
  status: string;
  autolight_status: string;
  brightness: number | null;
  automation: string;
  // Missing from an older home-api, and the limits are null for a light that has no temperature.
  color_temp_kelvin?: number | null;
  min_color_temp_kelvin?: number | null;
  max_color_temp_kelvin?: number | null;
};
export type Speaker = {
  status: string;
  is_muted: boolean | null;
  volume: number | null;
  media_title: string | null;
  media_artist: string | null;
  artwork: string | null;
  group: string;
  // Missing from an older home-api. The position is null when the music doesn't come from the queue.
  queue_position?: number | null;
  queue_size?: number | null;
  shuffle?: boolean | null;
};
/** Something to play, as Spotify has it. */
export type Pick = { uri: string; title: string; by: string; picture: string | null };
export type Found = { tracks: Pick[]; albums: Pick[]; playlists: Pick[] };
/** What came of asking in words: a sentence to show. */
export type Answer = { said: string; changed: boolean; /** The words in a recording, empty when there were none. */ heard?: string };
/** What someone asked for, typed or as a WAV recording. */
export type Asking = { words: string } | { recording: Uint8Array<ArrayBuffer> };
export type QueuedSong = { index: number; uri: string; title: string; by: string };
export type Queue = { total: number; songs: QueuedSong[] };
export type Thermostat = {
  mode: string;
  action: string | null;
  temperature: number | null;
  target_temperature: number | null;
  target_temperature_low: number | null;
  target_temperature_high: number | null;
};
export type Vacuum = {
  status: string;
  rooms: string[];
  can_pause: boolean;
  can_return: boolean;
  /** When the map was last drawn; null when there is none to show. */
  map_drawn?: string | null;
};
export type Point = [number, number];
/** All on one grid of 30 cm squares, y pointing down. */
export type FloorPlan = {
  width: number;
  height: number;
  rooms: { name: string; outline: Point[]; label: { x: number; y: number; width: number }; in_job: boolean }[];
  dock: Point | null;
  vacuum: Point | null;
};
export type Door = { state: string; lock_status?: string };

export type Home = {
  light: Record<string, Light>;
  speaker: Record<string, Speaker>;
  thermostat: Record<string, Thermostat>;
  vacuum: Record<string, Vacuum>;
  door: Record<string, Door>;
  /** One switch for the whole house, called "house". Missing from an older home-api. */
  adaptive_lighting?: Record<string, { status: string; sleep_status?: string }>;
};
export type Kind = keyof Home;

export type Command = {
  kind: Kind;
  command: string;
  names: string[];
  params?: Record<string, string | number | string[]>;
};

export const silent = (state: string) => state === 'unavailable' || state === 'unknown';

async function send(path: string, method: string, token: string | null, timeout: number, recording?: Uint8Array<ArrayBuffer>): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await httpFetch(`${API}${path}`, {
      method,
      // The page's server takes a command only with this header, which another site can't add.
      headers: {
        ...(token === null ? { 'X-Home-Request': '1' } : { Authorization: `Bearer ${token}` }),
        ...(recording && { 'Content-Type': 'audio/wav' }),
      },
      body: recording,
      ...(isPage && { redirect: 'manual', cache: 'no-store' }),
      signal: controller.signal,
    });
  } catch {
    throw new Error(`Can't reach the house. ${isPage ? 'Away from home? Turn on Tailscale.' : "Check that you're on your home network."}`);
  } finally {
    clearTimeout(timer);
  }
}

async function request<T>(path: string, method = 'GET', timeout = TIMEOUT_MS, recording?: Uint8Array<ArrayBuffer>): Promise<T> {
  const token = isPage ? null : await accessToken();
  let response = await send(path, method, token, timeout, recording);
  // Once the page's sign-in ends, Authentik answers with a redirect to its own.
  if (response.type === 'opaqueredirect') throw new SignedOutError();
  if (token !== null && response.status === 401) response = await send(path, method, await accessToken(token), timeout, recording);
  if (response.status === 401) throw new SignedOutError();
  if (!response.ok) {
    const { detail } = await response.json().catch(() => ({}));
    throw new Error(typeof detail === 'string' ? `${detail}.` : `The house answered with an error (${response.status}).`);
  }
  return response.json();
}

export function fetchHome(): Promise<Home> {
  return request('/home');
}

export function invoke({ kind, command, names, params = {} }: Command): Promise<unknown> {
  const pairs = [...names.map((name) => [kind, name]), ...Object.entries(params).flatMap(([key, value]) => [value].flat().map((v) => [key, String(v)]))];
  const query = pairs.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  return request(`/${kind}/${command}${query && `?${query}`}`, 'POST');
}

export function fetchFloorPlan(vacuum: string): Promise<FloorPlan> {
  return request(`/vacuum/${encodeURIComponent(vacuum)}/map`);
}

export function searchMusic(query: string): Promise<Found> {
  return request(`/music/search?query=${encodeURIComponent(query)}`);
}

export function askForMusic(asking: Asking, speaker: string): Promise<Answer> {
  const to = `/music/ask?speaker=${encodeURIComponent(speaker)}`;
  if ('recording' in asking) return request(to, 'POST', ASK_TIMEOUT_MS, asking.recording);
  return request(`${to}&words=${encodeURIComponent(asking.words)}`, 'POST', ASK_TIMEOUT_MS);
}

export function fetchQueue(speaker: string): Promise<Queue> {
  return request(`/music/queue?speaker=${encodeURIComponent(speaker)}`);
}

/** Home Assistant signs a picture's own address, so it loads without a sign-in. */
export const artworkUrl = (path: string) => new URL(path, HOME_ASSISTANT).href;

/** Speakers that play together, by the one that leads them. */
export type Group = { leader: string; names: string[] };
export function musicGroups(speakers: Record<string, Speaker>): Group[] {
  const groups = new Map<string, string[]>();
  for (const [name, speaker] of Object.entries(speakers)) {
    if (silent(speaker.status)) continue;
    groups.set(speaker.group, [...(groups.get(speaker.group) ?? []), name]);
  }
  return [...groups.values()].map((names) => ({ leader: names.find((name) => speakers[name].group === name) ?? names[0], names }));
}

/** The group most likely meant: one that is playing, else one that is paused, else any. */
export function likelyGroup(speakers: Record<string, Speaker>): Group | undefined {
  const groups = musicGroups(speakers);
  const having = (status: string) => groups.find(({ names }) => names.some((name) => speakers[name].status === status));
  return having('playing') ?? having('paused') ?? groups[0];
}
