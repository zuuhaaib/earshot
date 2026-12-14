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
