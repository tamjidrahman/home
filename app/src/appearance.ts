// The theme a person chose in Settings. It is no secret, so on the desktop it stays
// with the page rather than in the Keychain, and it is read before anything is drawn.
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { Appearance, Platform } from 'react-native';

export type Choice = 'system' | 'light' | 'dark';

const KEY = 'home.theme';
const web = Platform.OS === 'web';

function read(): Choice {
  try {
    const kept = web ? localStorage.getItem(KEY) : SecureStore.getItem(KEY);
    return kept === 'light' || kept === 'dark' ? kept : 'system';
  } catch {
    return 'system';
  }
}

/** Tells what the app doesn't draw itself: scroll bars, or a phone's sheets, alerts and status bar. */
function apply() {
  if (web) document.documentElement.style.colorScheme = choice === 'system' ? 'light dark' : choice;
  else Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice);
}

let choice = read();
if (choice !== 'system') apply();
const listeners = new Set<() => void>();

export function chooseTheme(next: Choice): void {
  choice = next;
  apply();
  listeners.forEach((listener) => listener());
  try {
    if (web) localStorage.setItem(KEY, next);
    else SecureStore.setItem(KEY, next);
  } catch {
    // It still holds until the app is closed.
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useChoice = (): Choice => useSyncExternalStore(subscribe, () => choice, () => choice);
