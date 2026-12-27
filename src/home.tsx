import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { callService, DEFAULT_SERVER, fetchHome, silent, type Call, type Home, type Kind, type Session } from './api';
import { getItem, removeItem, setItem } from './storage';
import { pretty } from './theme';

const TOKEN_KEY = 'home.token';
const SERVER_KEY = 'home.server';
const POLL_MS = 2000;
// Some devices report a change a few seconds after accepting it.
const HOLD_MS = 5000;
const FAILURE_MS = 5000;
// One missed reading is a blip; two in a row means the readings are stale.
const MISSES_BEFORE_STALE = 2;

type Settings = Record<string, string | number | boolean>;
type Change = { id: number; kind: Kind; name: string; set: Settings; doneAt?: number };

type HomeContext = {
  session: Session | null | undefined;
  home: Home | undefined;
  fresh: boolean;
  // Why Home Assistant can't be read, and the last command that failed.
  unreachable: string | null;
  failure: string | null;
  signIn: (session: Session) => Promise<void>;
  signOut: () => Promise<void>;
  // `what` completes "Couldn't update …".
  run: (what: string, calls: Call[], change?: { kind: Kind; names: string[]; set: Settings }) => Promise<void>;
};

const Context = createContext<HomeContext | null>(null);

// A newer press replaces whatever an older one said about the same settings.
function hold(held: Change[], next: Change[]): Change[] {
  const kept = held.flatMap((old) => {
    const newer = next.filter((n) => n.kind === old.kind && n.name === old.name);
    const set = { ...old.set };
    for (const n of newer) for (const key of Object.keys(n.set)) delete set[key];
    if (newer.some((n) => 'status' in n.set)) delete set.brightness;
    return Object.keys(set).length ? [{ ...old, set }] : [];
  });
  return [...kept, ...next];
}

function agrees(home: Home, { kind, name, set }: Change): boolean {
  const device = home[kind][name] as Record<string, unknown>;
  return Object.entries(set).every(([key, value]) =>
    // Lamps round brightness to steps of their own.
    key === 'brightness' ? Math.abs(Number(device[key] ?? 0) - Number(value)) <= 3 : device[key] === value,
  );
}

function settle(changes: Change[], home: Home, readAt: number): Change[] {
  return changes.filter(
    (c) => c.doneAt === undefined || readAt < c.doneAt || !(agrees(home, c) || readAt - c.doneAt >= HOLD_MS),
  );
}

function withChanges(home: Home, changes: Change[]): Home {
  return changes.reduce(
    (view, { kind, name, set }) => ({ ...view, [kind]: { ...view[kind], [name]: { ...view[kind][name], ...set } } }),
    home,
  );
}

export function HomeProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [reading, setReading] = useState<Home>();
  const [changes, setChanges] = useState<Change[]>([]);
  const [unreachable, setUnreachable] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const nextId = useRef(0);

  useEffect(() => {
    (async () => {
      const [token, server] = await Promise.all([getItem(TOKEN_KEY), getItem(SERVER_KEY)]);
      setSession(token ? { token, server: server ?? DEFAULT_SERVER } : null);
    })().catch(() => setSession(null));
  }, []);

  useEffect(() => {
    if (!session) return;
    let stopped = false;
    let busy = false;
    let misses = 0;
    const poll = async () => {
      if (busy || AppState.currentState === 'background') return;
      busy = true;
      const readAt = Date.now();
      try {
        const next = await fetchHome(session);
        if (stopped) return;
        setReading(next);
        setChanges((prev) => settle(prev, next, readAt));
        misses = 0;
        setUnreachable(null);
      } catch (e) {
        misses += 1;
        if (!stopped && misses >= MISSES_BEFORE_STALE) setUnreachable((e as Error).message);
      } finally {
        busy = false;
      }
    };
    poll();
    const timer = setInterval(poll, POLL_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') poll();
    });
    return () => {
      stopped = true;
      clearInterval(timer);
      subscription.remove();
    };
  }, [session]);

  useEffect(() => {
    if (!failure) return;
    const timer = setTimeout(() => setFailure(null), FAILURE_MS);
    return () => clearTimeout(timer);
  }, [failure]);

  const run = useCallback<HomeContext['run']>(
    async (what, calls, change) => {
      if (!session) return;
      const id = nextId.current++;
      if (change) {
        const { kind, names, set } = change;
        setChanges((prev) => hold(prev, names.map((name) => ({ id, kind, name, set }))));
      }
      setFailure(null);
      const results = await Promise.allSettled(calls.map((call) => callService(session, call)));
      if (results.some((r) => r.status === 'rejected')) {
        setChanges((prev) => prev.filter((c) => c.id !== id));
        setFailure(`Couldn't update ${what}.`);
        if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        return;
      }
      const doneAt = Date.now();
      setChanges((prev) => prev.map((c) => (c.id === id ? { ...c, doneAt } : c)));
    },
    [session],
  );

  const signIn = useCallback(async (next: Session) => {
    const first = await fetchHome(next);
    await Promise.all([setItem(TOKEN_KEY, next.token), setItem(SERVER_KEY, next.server)]);
    setReading(first);
    setSession(next);
  }, []);

  const signOut = useCallback(async () => {
    await removeItem(TOKEN_KEY);
    setSession(null);
    setReading(undefined);
    setChanges([]);
    setUnreachable(null);
    setFailure(null);
  }, []);

  const home = useMemo(() => reading && withChanges(reading, changes), [reading, changes]);
  const value = useMemo(
    () => ({ session, home, fresh: !unreachable, unreachable, failure, signIn, signOut, run }),
    [session, home, unreachable, failure, signIn, signOut, run],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useHome(): HomeContext {
  const context = useContext(Context);
  if (!context) throw new Error('useHome must be used inside HomeProvider');
  return context;
}

/** The most pressing thing about the house, if there is one. */
export function useWarning(): string | null {
  const { home, fresh } = useHome();
  if (!fresh) return null;
  const door = Object.entries(home?.door ?? {}).find(([, { lock }]) => lock !== undefined && lock !== 'locked' && !silent(lock));
  return door ? `${pretty(door[0])} is ${door[1].lock}` : null;
}
