import * as SecureStore from 'expo-secure-store';
import { markSeen, seen } from '../once';

jest.mock('expo-secure-store', () => {
  const kept = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (k: string) => kept.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => void kept.set(k, v)),
  };
});

test('asks each person once, and never when storage is broken', async () => {
  expect(await seen('settle-in.a')).toBe(false);
  expect(await markSeen('settle-in.a')).toBe(true);
  expect(await seen('settle-in.a')).toBe(true);
  expect(await seen('settle-in.b')).toBe(false);

  jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('locked'));
  expect(await seen('settle-in.b')).toBe(true);
  jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('locked'));
  expect(await markSeen('settle-in.b')).toBe(false);
});
