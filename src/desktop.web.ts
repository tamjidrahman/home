// What the desktop app (src-tauri) does for the page it shows.
import { invoke, isTauri } from '@tauri-apps/api/core';
import { fetch as rustFetch } from '@tauri-apps/plugin-http';
import type { BrowserAnswer } from './desktop';

export const isDesktop = isTauri();

/** From Rust on the desktop, where a page's own requests would need the house to allow its address. */
export const httpFetch: typeof fetch = (input, init) => (isDesktop ? rustFetch(input as string, init) : fetch(input, init));

export const secrets = {
  get: (key: string) => invoke<string | null>('secret_get', { key }),
  set: (key: string, value: string) => invoke<void>('secret_set', { key, value }),
  remove: (key: string) => invoke<void>('secret_remove', { key }),
};

export async function signInWithBrowser(authorize: string): Promise<BrowserAnswer | null> {
  try {
    return await invoke<BrowserAnswer>('sign_in', { authorize });
  } catch (why) {
    // Rust sends its errors as plain words.
    if (why === 'cancelled') return null;
    throw new Error(String(why));
  }
}

export const cancelBrowserSignIn = () => invoke<void>('cancel_sign_in');
