// Looks for a newer version of the desktop app, or of home.basha.cloud while it is open.
import { invoke } from '@tauri-apps/api/core';
import { useSyncExternalStore } from 'react';
import { isDesktop } from './desktop';
import { isPage } from './page';
import type { Update } from './update';

const EVERY_MS = isDesktop ? 6 * 60 * 60_000 : 5 * 60_000;
const TIMEOUT_MS = 8000;

let update: Update = { version: null, ready: false, next: null, busy: false, failure: null };
const listeners = new Set<() => void>();

function set(change: Partial<Update>) {
  update = { ...update, ...change };
  listeners.forEach((listener) => listener());
}

// The name of the page's script has its content's hash in it.
const script = (html: string) => html.match(/\/_expo\/static\/js\/web\/entry-\w+\.js/)?.[0];

async function check(): Promise<void> {
  if (update.ready || update.busy) return;
  try {
    if (isDesktop) {
      const next = await invoke<string | null>('update_check');
      if (next) set({ ready: true, next });
      return;
    }
    if (document.hidden) return;
    const response = await fetch('/', { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return;
    const [served, running] = [script(await response.text()), script(document.documentElement.innerHTML)];
    if (served && running && served !== running) set({ ready: true });
  } catch {
    // Not being able to look is no trouble of the person's. It looks again later.
  }
}

if (isDesktop) invoke<string>('app_version').then((version) => set({ version }), () => {});
if (isDesktop || isPage) {
  check();
  setInterval(check, EVERY_MS);
  // A page left in the background may be a day old when it is looked at again.
  if (isPage) document.addEventListener('visibilitychange', check);
}

export async function install(): Promise<void> {
  if (isPage) return window.location.reload();
  set({ busy: true, failure: null });
  try {
    // The app restarts before this answers, unless the newer version has been withdrawn.
    await invoke('update_install');
    set({ busy: false, ready: false, next: null });
  } catch (why) {
    console.error(why);
    set({ busy: false, failure: "The update couldn't be installed. Check the connection and try again." });
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useUpdate = (): Update => useSyncExternalStore(subscribe, () => update);
