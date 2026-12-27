import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { isDesktop, secrets } from './desktop';

// SecureStore has no web implementation; localStorage keeps the browser preview usable.
const web = Platform.OS === 'web';

export async function getItem(key: string): Promise<string | null> {
  if (isDesktop) return secrets.get(key);
  return web ? localStorage.getItem(key) : SecureStore.getItemAsync(key);
}

export async function setItem(key: string, value: string): Promise<void> {
  if (isDesktop) await secrets.set(key, value);
  else if (web) localStorage.setItem(key, value);
  else await SecureStore.setItemAsync(key, value);
}

export async function removeItem(key: string): Promise<void> {
  if (isDesktop) await secrets.remove(key);
  else if (web) localStorage.removeItem(key);
  else await SecureStore.deleteItemAsync(key);
}
