import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// SecureStore has no web implementation; localStorage keeps the browser preview usable.
const web = Platform.OS === 'web';

export async function getItem(key: string): Promise<string | null> {
  return web ? localStorage.getItem(key) : SecureStore.getItemAsync(key);
}

export async function setItem(key: string, value: string): Promise<void> {
  if (web) localStorage.setItem(key, value);
  else await SecureStore.setItemAsync(key, value);
}

export async function removeItem(key: string): Promise<void> {
  if (web) localStorage.removeItem(key);
  else await SecureStore.deleteItemAsync(key);
}
