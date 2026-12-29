/** Things this phone has already shown somebody, so they're only asked once. */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// secure storage only takes these characters in a key
const keyFor = (what: string) => `earshot.once.${what.replace(/[^A-Za-z0-9._-]/g, '_')}`;

/** Storage that won't answer counts as seen: better to skip a prompt than to nag on every launch. */
export async function seen(what: string): Promise<boolean> {
  try {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(keyFor(what)) : await SecureStore.getItemAsync(keyFor(what));
    return !!raw;
  } catch {
    return true;
  }
}

/** Whether to show something today that's only for its first `days` days on this phone, and counts today if so. */
export async function onFewDays(what: string, days: number): Promise<boolean> {
  try {
    const key = keyFor(what);
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(key) : await SecureStore.getItemAsync(key);
    const shown = raw ? raw.split(',') : [];
    const today = new Date().toDateString();
    if (shown.includes(today)) return true;
    if (shown.length >= days) return false;
    const now = [...shown, today].join(',');
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, now);
    else await SecureStore.setItemAsync(key, now);
    return true;
  } catch {
    return false;
  }
}

/** Resolves to whether it stuck. */
export async function markSeen(what: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(keyFor(what), '1');
    else await SecureStore.setItemAsync(keyFor(what), '1');
    return true;
  } catch {
    return false;
  }
}
