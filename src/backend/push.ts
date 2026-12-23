/**
 * Push notifications on this phone: asking permission, telling the server where
 * to reach this phone, and opening the right screen when one is tapped. What
 * gets sent, and when, is decided by the server (supabase/schema.sql).
 */
import { useEffect } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { callServer, onLogOut } from './accounts';
import { cloudConfigured } from './config';

let here = '';
/** The screen in front, so a chat or jam you're already reading doesn't buzz about itself. */
export const onScreen = (path: string) => {
  here = path;
};

// Only asked while the app is open; otherwise the phone shows them all.
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const show = !(/^\/(chat|jam)\//.test(here) && n.request.content.data?.url === here);
      return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
    },
  });
}

/** Android in Expo Go can't receive pushes; a real build can. Phone-only mode has no server to send them. */
export const pushSupported = () =>
  cloudConfigured() && Platform.OS !== 'web' && !(Platform.OS === 'android' && Constants.executionEnvironment === 'storeClient');

export type PushState = 'unsupported' | 'ask' | 'on' | 'off';

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported';
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return 'on';
  return p.canAskAgain ? 'ask' : 'off';
}

// Android 13 won't show the permission prompt, or hand out a token, until a channel exists.
const channel = () =>
  Platform.OS === 'android'
    ? Notifications.setNotificationChannelAsync('default', { name: 'Songs and messages', importance: AndroidImportance.HIGH })
    : Promise.resolve(null);

// The address this phone gave the server. Kept between launches, so logging out can always take it back.
const KEY = 'earshot.push';
const reachMe = (token: string) => callServer('register_push_token', { p_token: token });

/** Tell the server how to reach this phone, for whoever is logged in. */
async function register() {
  await channel();
  // Claim the known address before switching this phone's notifications back on: if the last account logged out
  // offline, the server still thinks it's theirs, and their messages would land here.
  const known = localStorage.getItem(KEY);
  if (known) await reachMe(known);
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  if (data === known) return;
  localStorage.setItem(KEY, data);
  await reachMe(data);
}

/**
 * Logging out: the server stops sending here. If it can't be told (offline), the phone itself stops listening until
 * someone logs in again.
 */
async function stopPush() {
  if (!pushSupported()) return;
  const known = localStorage.getItem(KEY);
  try {
    if (!known) throw new Error('no address on record');
    await callServer('forget_push_token', { p_token: known });
    localStorage.removeItem(KEY);
  } catch {
    await Notifications.setAutoServerRegistrationEnabledAsync(false); // or it switches itself back on next launch
    await Notifications.unregisterForNotificationsAsync();
  }
}
onLogOut(stopPush);

/** Show the system prompt, and register if the answer is yes. Resolves to whether notifications are now on. */
export async function turnOnPush(): Promise<boolean> {
  await channel();
  const { granted } = await Notifications.requestPermissionsAsync();
  if (granted) await register();
  return granted;
}

/** Take one screen's notifications (e.g. '/chat/abc') out of the tray once it's been read. Everyone else's stay. */
export async function clearNotificationsFor(url: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const shown = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(
    shown.filter((n) => n.request.content.data?.url === url).map((n) => Notifications.dismissNotificationAsync(n.request.identifier)),
  );
}

/** Mount once in the signed-in app: keeps this phone registered, and opens what a tapped notification points at. */
export function usePush(userId: string | null) {
  useEffect(() => {
    if (!userId || !pushSupported()) return;
    Notifications.getPermissionsAsync()
      .then((p) => (p.granted ? register() : undefined))
      .catch(() => {}); // offline, say; it registers again next launch
  }, [userId]);

  useEffect(() => {
    if (!userId || Platform.OS === 'web') return;
    const open = (response: Notifications.NotificationResponse) => {
      const url = response.notification.request.content.data?.url;
      if (typeof url !== 'string' || !url.startsWith('/')) return;
      // likes are sent as a city link so versions without the likes screen still open somewhere
      const post = /^\/city\?post=(\d+)$/.exec(url)?.[1];
      router.push((post ? `/likes/${post}` : url) as Href);
    };
    // the app was opened by tapping one
    Notifications.getLastNotificationResponseAsync()
      .then((last) => {
        if (!last) return;
        open(last);
        return Notifications.clearLastNotificationResponseAsync();
      })
      .catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [userId]);
}
