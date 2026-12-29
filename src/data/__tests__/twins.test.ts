import { onFewDays } from '../once';
import { cityAndCountry, verdict, whereabouts } from '../twins';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({ getItemAsync: async (k: string) => mockStore.get(k) ?? null, setItemAsync: async (k: string, v: string) => void mockStore.set(k, v) }));
jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

test('each range has its own line', () => {
  const ranges = [[49, 59], [60, 69], [70, 79], [80, 89], [90, 99]];
  for (const [from, to] of ranges) expect(verdict(from)).toBe(verdict(to));
  expect(new Set(ranges.map(([n]) => verdict(n))).size).toBe(5);
});

test('says only as much about where they are as the server did', () => {
  expect(whereabouts({ city: 'Toronto', country: 'CA' })).toBe('Your twin is in Toronto, Canada.');
  expect(whereabouts({ city: 'Leeds, England', country: 'GB' })).toBe('Your twin is in Leeds, United Kingdom.');
  expect(cityAndCountry('Singapore')).toBe('Singapore');
  expect(whereabouts({ city: null, country: 'US' })).toBe('Your twin is in the United States.');
  expect(whereabouts({ city: null, country: null })).toBe('Your twin is out there somewhere.');
});

test('shows on two different days, however often it’s opened, then stops', async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 29, 9) });
  const days = [29, 29, 31, 31, 32, 40].map((d) => new Date(2026, 11, d, 9));
  const shown = [];
  for (const d of days) {
    jest.setSystemTime(d);
    shown.push(await onFewDays('note', 2));
  }
  expect(shown).toEqual([true, true, true, true, false, false]);
  jest.useRealTimers();
});
