import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { fetchHome, invoke, silent, type Command, type Home, type Kind } from './api';
import { endSession, fetchAccount, redeem, restore, SignedOutError } from './auth';
import { pretty } from './theme';

const POLL_MS = 2000;
// Some devices report a change a few seconds after accepting it.
const HOLD_MS = 5000;
const FAILURE_MS = 5000;
const ACCOUNT_RETRY_MS = 30_000;
// One missed reading is a blip; two in a row means the readings are stale.
const MISSES_BEFORE_STALE = 2;

// Lamps round these to steps of their own.
const ROUNDING: Record<string, number> = { brightness: 3, color_temp_kelvin: 50 };

type Settings = Record<string, string | number | boolean>;
type Change = { id: number; kind: Kind; name: string; set: Settings; doneAt?: number };

type HomeContext = {
  /** Undefined until the phone's storage has been read. */
  signedIn: boolean | undefined;
  /** Why the last sign-in ended, when it wasn't the person's doing. */
  ended: string | null;
  /** The name of who is signed in, once it is known. */
  account: string | null;
  home: Home | undefined;
  fresh: boolean;
  // Why Home Assistant can't be read, and the last command that failed.
  unreachable: string | null;
  failure: string | null;
  signIn: (code: string, verifier: string) => Promise<void>;
  signOut: () => Promise<void>;
  // `what` completes "Couldn't update …".
  run: (what: string, commands: Command[], change?: { kind: Kind; names: string[]; set: Settings }) => Promise<void>;
};

const Context = createContext<HomeContext | null>(null);

// A newer press replaces whatever an older one said about the same settings.
function hold(held: Change[], next: Change[]): Change[] {
  const kept = held.flatMap((old) => {
    const newer = next.filter((n) => n.kind === old.kind && n.name === old.name);
    const set = { ...old.set };
    for (const n of newer) for (const key of Object.keys(n.set)) delete set[key];
    if (newer.some((n) => 'status' in n.set)) delete set.brightness;
    // Dimming sets the status too, and leaves the temperature alone.
    if (newer.some((n) => n.set.status === 'off')) delete set.color_temp_kelvin;
    return Object.keys(set).length ? [{ ...old, set }] : [];
  });
  return [...kept, ...next];
}

function agrees(home: Home, { kind, name, set }: Change): boolean {
  const device = (home[kind]?.[name] ?? {}) as Record<string, unknown>;
  return Object.entries(set).every(([key, value]) =>
    key in ROUNDING ? Math.abs(Number(device[key] ?? 0) - Number(value)) <= ROUNDING[key] : device[key] === value,
  );
}

function settle(changes: Change[], home: Home, readAt: number): Change[] {
  return changes.filter(
    (c) => c.doneAt === undefined || readAt < c.doneAt || !(agrees(home, c) || readAt - c.doneAt >= HOLD_MS),
  );
}

function withChanges(home: Home, changes: Change[]): Home {
  return changes.reduce(
    (view, { kind, name, set }) => ({ ...view, [kind]: { ...view[kind], [name]: { ...view[kind]?.[name], ...set } } }),
    home,
  );
}

export function HomeProvider({ children }: { children: ReactNode }) {
  const [signedIn, setSignedIn] = useState<boolean>();
  const [ended, setEnded] = useState<string | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [reading, setReading] = useState<Home>();
  const [changes, setChanges] = useState<Change[]>([]);
  const [unreachable, setUnreachable] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const nextId = useRef(0);

  useEffect(() => {
    restore().then(setSignedIn, () => setSignedIn(false));
  }, []);

  const signOut = useCallback(async () => {
    await endSession();
    setSignedIn(false);
    setEnded(null);
    setAccount(null);
    setReading(undefined);
    setChanges([]);
    setUnreachable(null);
    setFailure(null);
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    let stopped = false;
    let busy = false;
    let misses = 0;
    const poll = async () => {
      if (busy || AppState.currentState === 'background') return;
      busy = true;
      const readAt = Date.now();
      try {
        const next = await fetchHome();
        if (stopped) return;
        setReading(next);
        setChanges((prev) => settle(prev, next, readAt));
        misses = 0;
        setUnreachable(null);
      } catch (e) {
        if (stopped) return;
        if (e instanceof SignedOutError) {
          await signOut();
          setEnded(e.message);
          return;
        }
        misses += 1;
        if (misses >= MISSES_BEFORE_STALE) setUnreachable((e as Error).message);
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
  }, [signedIn, signOut]);

  useEffect(() => {
    if (!signedIn) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const name = await fetchAccount();
        if (!stopped) setAccount(name);
      } catch {
        if (!stopped) timer = setTimeout(load, ACCOUNT_RETRY_MS);
      }
    };
    load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [signedIn]);

  useEffect(() => {
    if (!failure) return;
    const timer = setTimeout(() => setFailure(null), FAILURE_MS);
    return () => clearTimeout(timer);
  }, [failure]);

  const run = useCallback<HomeContext['run']>(
    async (what, commands, change) => {
      const id = nextId.current++;
      if (change) {
        const { kind, names, set } = change;
        setChanges((prev) => hold(prev, names.map((name) => ({ id, kind, name, set }))));
      }
      setFailure(null);
      const results = await Promise.allSettled(commands.map(invoke));
      if (results.some((r) => r.status === 'rejected')) {
        setChanges((prev) => prev.filter((c) => c.id !== id));
        setFailure(`Couldn't update ${what}.`);
        if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        return;
      }
      const doneAt = Date.now();
      setChanges((prev) => prev.map((c) => (c.id === id ? { ...c, doneAt } : c)));
    },
    [],
  );

  const signIn = useCallback(async (code: string, verifier: string) => {
    await redeem(code, verifier);
    try {
      setReading(await fetchHome());
    } catch (e) {
      await endSession();
      throw e instanceof SignedOutError ? new Error("You signed in, but the house didn't accept it.") : e;
    }
    setEnded(null);
    setSignedIn(true);
  }, []);

  const home = useMemo(() => reading && withChanges(reading, changes), [reading, changes]);
  const value = useMemo(
    () => ({ signedIn, ended, account, home, fresh: !unreachable, unreachable, failure, signIn, signOut, run }),
    [signedIn, ended, account, home, unreachable, failure, signIn, signOut, run],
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
  const door = Object.entries(home?.door ?? {}).find(([, { lock_status: lock }]) => lock !== undefined && lock !== 'locked' && !silent(lock));
  return door ? `${pretty(door[0])} is ${door[1].lock_status}` : null;
}
