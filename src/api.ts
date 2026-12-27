import { DOORS, LIGHTS, SPEAKERS, THERMOSTAT, VACUUM, VACUUM_MAP } from './config';

export const DEFAULT_SERVER = 'https://homeassistant.basha.cloud';
const TIMEOUT_MS = 8000;
// Bits of a vacuum's supported_features.
const PAUSE = 4;
const RETURN_HOME = 16;

export type Session = { server: string; token: string };

export type Light = { status: string; auto: string; brightness: number | null };
export type Speaker = {
  status: string;
  muted: boolean;
  volume: number | null;
  title: string | null;
  artist: string | null;
  artwork: string | null;
  group: string;
};
export type Thermostat = {
  mode: string;
  action: string | null;
  temperature: number | null;
  target: number | null;
  low: number | null;
  high: number | null;
};
export type Vacuum = {
  status: string;
  rooms: { id: number; name: string }[];
  canPause: boolean;
  canReturn: boolean;
};
export type Door = { state: string; lock?: string };

export type Home = {
  light: Record<string, Light>;
  speaker: Record<string, Speaker>;
  thermostat: Record<string, Thermostat>;
  vacuum: Record<string, Vacuum>;
  door: Record<string, Door>;
};
export type Kind = keyof Home;

export type Call = { domain: string; service: string; data: Record<string, unknown> };

type EntityState = { entity_id: string; state: string; attributes: Record<string, any> };

export const silent = (state: string) => state === 'unavailable' || state === 'unknown';

async function request<T>({ server, token }: Session, path: string, body?: object): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${server}/api${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: controller.signal,
    }).catch(() => {
      throw new Error("Can't reach Home Assistant. Check that you're on your home network.");
    });
    if (response.status === 401) throw new Error('Home Assistant refused the access token.');
    if (!response.ok) throw new Error(`Home Assistant answered with an error (${response.status}).`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

const mapValues = <A, B>(source: Record<string, A>, fn: (value: A) => B): Record<string, B> =>
  Object.fromEntries(Object.entries(source).map(([key, value]) => [key, fn(value)]));

export async function fetchHome(session: Session): Promise<Home> {
  const list = await request<EntityState[]>(session, '/states');
  const states = new Map(list.map((entity) => [entity.entity_id, entity]));
  const read = (id: string) => states.get(id) ?? { state: 'unavailable', attributes: {} as Record<string, any> };

  return {
    light: mapValues(LIGHTS, ({ entity, automation }) => {
      const { state, attributes } = read(entity);
      return { status: state, auto: read(automation).state, brightness: attributes.brightness ?? null };
    }),
    speaker: mapValues(SPEAKERS, (id) => {
      const { state, attributes: a } = read(id);
      return {
        status: state,
        muted: a.is_volume_muted === true,
        volume: a.volume_level == null ? null : Math.round(a.volume_level * 100),
        title: a.media_title ?? null,
        artist: a.media_artist ?? null,
        artwork: a.entity_picture ? new URL(a.entity_picture, session.server).href : null,
        group: a.group_members?.[0] ?? id,
      };
    }),
    thermostat: mapValues({ thermostat: THERMOSTAT }, (id) => {
      const { state, attributes: a } = read(id);
      return {
        mode: state,
        action: a.hvac_action ?? null,
        temperature: a.current_temperature ?? null,
        target: a.temperature ?? null,
        low: a.target_temp_low ?? null,
        high: a.target_temp_high ?? null,
      };
    }),
    vacuum: mapValues({ vacuum: VACUUM }, (id) => {
      const { state, attributes } = read(id);
      const features = attributes.supported_features ?? 0;
      return {
        status: state,
        rooms: attributes.rooms?.[VACUUM_MAP] ?? [],
        canPause: (features & PAUSE) !== 0,
        canReturn: (features & RETURN_HOME) !== 0,
      };
    }),
    door: mapValues(DOORS, ({ sensor, lock }) => {
      const { state } = read(sensor);
      return {
        state: state === 'on' ? 'open' : state === 'off' ? 'closed' : 'unavailable',
        ...(lock && { lock: read(lock).state }),
      };
    }),
  };
}

export function callService(session: Session, { domain, service, data }: Call): Promise<unknown> {
  return request(session, `/services/${domain}/${service}`, data);
}

// Who a music command goes to: the groups that are playing, else the ones that
// are paused, else any. One speaker stands for each group, so a group does not
// skip once per member.
export function musicTargets(speakers: Record<string, Speaker>) {
  const groups = new Map<string, string[]>();
  for (const [name, speaker] of Object.entries(speakers)) {
    if (silent(speaker.status)) continue;
    groups.set(speaker.group, [...(groups.get(speaker.group) ?? []), name]);
  }
  const all = [...groups];
  const having = (status: string) => all.filter(([, names]) => names.some((name) => speakers[name].status === status));
  const chosen = [having('playing'), having('paused'), all].find((found) => found.length) ?? [];
  return {
    leaders: chosen.map(([leader, names]) => names.map((n) => SPEAKERS[n]).find((id) => id === leader) ?? SPEAKERS[names[0]]),
    members: chosen.flatMap(([, names]) => names),
  };
}
