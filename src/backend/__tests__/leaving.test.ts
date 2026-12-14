/** Logging out and unlinking have to work, or say so, when the server can't be reached. */
import * as Notifications from 'expo-notifications';
import { logOut } from '../accounts';
import { turnOnPush } from '../push';
import { connectedAs, disconnect } from '../../lastfm/client';

const TOKEN = 'ExponentPushToken[this-phone]';
const mockRpc = jest.fn();
const mockKept = new Map<string, string>();

jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn(), setAudioModeAsync: jest.fn() }));
jest.mock('expo-router', () => ({ router: {} }));
jest.mock('expo-sqlite/localStorage/install', () => ({}));
jest.mock('../config', () => ({ ...jest.requireActual('../config'), cloudConfigured: () => true }));
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ rpc: (...a: unknown[]) => mockRpc(...a), auth: { signOut: async () => ({}), startAutoRefresh() {}, stopAutoRefresh() {} } }),
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockKept.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockKept.set(k, v),
  deleteItemAsync: async (k: string) => void mockKept.delete(k),
}));
jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 4 },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[this-phone]' })),
  setAutoServerRegistrationEnabledAsync: jest.fn(async () => {}),
  unregisterForNotificationsAsync: jest.fn(async () => {}),
}));

const online = (answers: Record<string, unknown> = {}) => mockRpc.mockImplementation(async (fn: string) => ({ data: answers[fn] ?? null, error: null }));
const offline = () => mockRpc.mockImplementation(async () => ({ data: null, error: { message: 'Network request failed' } }));
const asked = () => mockRpc.mock.calls.map((c) => c[0]);

beforeEach(() => {
  jest.clearAllMocks();
  mockKept.clear();
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
  });
});

test('logging out online takes this phone off the server', async () => {
  online();
  await turnOnPush();
  await logOut();
  expect(mockRpc).toHaveBeenLastCalledWith('forget_push_token', { p_token: TOKEN });
  expect(Notifications.unregisterForNotificationsAsync).not.toHaveBeenCalled();
});

test('logging out offline silences the phone, and the next person claims it before it can ring again', async () => {
  online();
  await turnOnPush();
  offline();
  await logOut();
  expect(Notifications.setAutoServerRegistrationEnabledAsync).toHaveBeenCalledWith(false);
  expect(Notifications.unregisterForNotificationsAsync).toHaveBeenCalled();

  (Notifications.getExpoPushTokenAsync as jest.Mock).mockClear();
  await expect(turnOnPush()).rejects.toThrow(); // still can't claim it, so it stays silent
  expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();

  online();
  mockRpc.mockClear();
  await turnOnPush();
  expect(mockRpc).toHaveBeenCalledWith('register_push_token', { p_token: TOKEN });
});

test('unlinking Last.fm offline fails out loud and stays linked; the server has the last word', async () => {
  online({ get_lastfm: 'ana_listens' });
  expect(await connectedAs('ana')).toBe('ana_listens');
  offline();
  await expect(disconnect('ana')).rejects.toThrow();
  expect(await connectedAs('ana')).toBe('ana_listens');

  online(); // unlinked on another phone
  mockRpc.mockClear();
  expect(await connectedAs('ana')).toBeNull();
  expect(asked()).not.toContain('set_lastfm'); // and this one doesn't put it back
  offline();
  expect(await connectedAs('ana')).toBeNull();
});
