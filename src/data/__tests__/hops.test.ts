import type { EarshotApi } from '../api';

const kept = new Map<string, string>();
const api = { getRoomHops: async (seen: string[]) => ['a', 'b', 'c'].filter((id) => !seen.includes(id)) } as unknown as EarshotApi;

/** The app opened fresh: nothing in memory, only what the phone kept. */
const open = () => {
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('../hops') as typeof import('../hops');
};

beforeEach(() => {
  kept.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) },
  });
});

test('rooms you have seen stay seen after the app closes, until you have been through everyone', async () => {
  let hops = open();
  hops.lookedAt('a');
  hops = open();
  expect(await hops.nextHops(api, [])).toEqual(['b', 'c']);
  hops.lookedAt('b');
  hops.lookedAt('c');
  hops = open();
  expect(await hops.nextHops(api, [])).toEqual(['a', 'b', 'c']);
  expect(await open().nextHops(api, ['a'])).toEqual(['b', 'c']);
});

test('a garbled or full phone never stops the hopping', async () => {
  kept.set('earshot.hops.looked', '{nope');
  const hops = open();
  globalThis.localStorage.setItem = () => {
    throw new Error('full');
  };
  hops.lookedAt('a');
  expect(await hops.nextHops(api, [])).toEqual(['b', 'c']);
});
