/**
 * How many trips to the server one event costs, with Nearby, City, Inbox and a chat all open behind each other. What each
 * screen loads, and when, is read out of its own file, so this follows the screens as they change.
 */
import { readFileSync } from 'fs';
import * as mockReact from 'react';
import { DataProvider, reloadEverything, useApi, useLive, usePulse, useSession, type EarshotApi, type Topic } from '..';

// a page to draw on (jsdom comes with jest-expo; its own jest environment clashes with React Native's)
const { window } = new (jest.requireActual('jsdom').JSDOM)('');
Object.assign(globalThis, { document: window.document, HTMLIFrameElement: window.HTMLIFrameElement });
const { createRoot } = jest.requireActual('react-dom/client');
const { act } = mockReact;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mockCalls: string[] = [];
let mockNotice: (what: string) => void = () => {};
const mockFront = mockReact.createContext(true);

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const front = mockReact.useContext(mockFront);
    mockReact.useEffect(() => (front ? effect() : undefined), [front, effect]);
  },
}));
jest.mock('@/backend/config', () => ({ cloudConfigured: () => true }));
jest.mock('@/backend/accounts', () => ({
  isLoggedIn: async () => true,
  logOut: async () => {},
  callServer: async (fn: string) => {
    mockCalls.push(fn);
    if (fn !== 'get_session') return null;
    return { me: { id: 'u1', homeCity: 'Toronto' }, sharing: true, areaId: 'to-annex', areaSource: 'gps', nowPlaying: null, needsProfile: false };
  },
}));
jest.mock('@/backend/live', () => ({
  listenToServer: (_: string[], onNotice: (what: string) => void, onState: (live: boolean) => void) => {
    mockNotice = onNotice;
    onState(true);
    return () => {};
  },
}));
jest.mock('../local/LocalApi', () => ({}));
jest.mock('../local/expoDriver', () => ({}));
jest.mock('../local/expoSecurity', () => ({}));
jest.mock('@/ui/print', () => ({ Paper: () => null }));

/** Each useLive in a file: which call it makes and what it listens for. */
const loads = (files: string[]) =>
  files.flatMap((f) =>
    [...readFileSync(`src/${f}`, 'utf8').matchAll(/useLive\(\s*(?:async )?\(a\) =>[^]*?\ba\.(\w+)\([^]*?(\['[^\]]*\])/g)].map((m) => ({
      call: m[1] as keyof EarshotApi,
      topics: JSON.parse(m[2].replace(/'/g, '"')) as Topic[],
    })),
  );
const FILES: Record<string, string[]> = {
  tabs: ['app/(tabs)/_layout.tsx'],
  nearby: ['app/(tabs)/index.tsx', 'ui/WorldPosts.tsx'],
  city: ['app/(tabs)/city.tsx', 'ui/BracketStrip.tsx', 'ui/JamStrip.tsx', 'ui/ArtistSearch.tsx'],
  inbox: ['app/(tabs)/inbox.tsx'],
  chat: ['app/chat/[id].tsx'],
};

let api: EarshotApi;
function Load({ call, topics }: ReturnType<typeof loads>[number]) {
  useLive((a) => (a[call] as (...args: unknown[]) => Promise<unknown>)('1', []), topics);
  return null;
}
function Screen({ name }: { name: string }) {
  const mine = useApi();
  mockReact.useEffect(() => void (api = mine), [mine]);
  useSession();
  return loads(FILES[name]).map((l, i) => <Load key={i} {...l} />);
}
function Beat() {
  usePulse(5_000);
  return null;
}

const root = createRoot(document.createElement('div'));
const wait = (ms = 1000) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
/** Shows these screens in front, with the rest open behind them. Answers what coming to the front cost. */
async function show(...front: string[]) {
  mockCalls = [];
  await act(async () =>
    root.render(
      <DataProvider>
        {Object.keys(FILES).map((name) => (
          <mockFront.Provider key={name} value={front.includes(name)}>
            <Screen name={name} />
            {name === 'chat' && <Beat />}
          </mockFront.Provider>
        ))}
      </DataProvider>,
    ),
  );
  await wait();
  return mockCalls.sort();
}
async function cost(event: () => unknown) {
  mockCalls = [];
  await act(async () => void (await event()));
  await wait();
  return mockCalls.sort();
}

beforeAll(async () => {
  jest.useFakeTimers();
  for (const [name, files] of Object.entries(FILES)) for (const f of files) if (!loads([f]).length) throw new Error(`nothing found in ${f} for ${name}`);
  await show('nearby', 'tabs');
  await wait(3000); // past opening, when the first beat sits out
  // been everywhere once, so nothing is waiting to catch up
  for (const tab of ['nearby', 'city', 'inbox']) await show(tab, 'tabs');
  await show('chat');
  for (const tab of ['nearby', 'city', 'inbox']) await show(tab, 'tabs');
});
afterAll(() => jest.useRealTimers());

test('in a chat, a message costs the chat and nothing else, and the inbox catches up when you go back', async () => {
  await show('chat');
  expect(await cost(() => mockNotice('chat'))).toEqual(['get_chat']);
  expect(await cost(() => api.markChatRead('1', ''))).toEqual(['mark_chat_read']);
  expect(await cost(() => api.sendMessage('1', 'hi'))).toEqual(['get_chat', 'send_message']);

  expect(await show('inbox', 'tabs')).toEqual(['get_inbox', 'get_inbox_badge']);
  expect(await show('chat')).toEqual([]); // nothing changed since
  expect(await show('nearby', 'tabs')).toEqual([]); // messages never touched it
});

test('on a tab, a message costs the number on the inbox', async () => {
  await show('nearby', 'tabs');
  expect(await cost(() => mockNotice('chat'))).toEqual(['get_inbox_badge']);
  await show('inbox', 'tabs');
  expect(await cost(() => mockNotice('chat'))).toEqual(['get_inbox', 'get_inbox_badge']);
});

test('a song request still reaches the cards in front of you, and the hidden ones when you get to them', async () => {
  await show('city', 'tabs');
  expect(await cost(() => mockNotice('inbox'))).toEqual(['find_artists', 'get_brackets', 'get_city_feed', 'get_inbox_badge', 'get_jams']);
  expect(await show('nearby', 'tabs')).toEqual(['get_busy_areas', 'get_city_feed', 'get_friends', 'get_nearby']);
});

test('who you are is always kept up to date, even on screens behind', async () => {
  await show('chat');
  expect(await cost(() => api.setFindable(true))).toEqual(['get_chat', 'get_session', 'set_findable']);
});

test('back online: what is in front reloads, the rest when you get there', async () => {
  await show('chat');
  await wait(2000);
  expect(await cost(reloadEverything)).toEqual(['get_chat', 'get_session']);
});

test('sitting in a chat for ten minutes while live updates work', async () => {
  await show('chat');
  mockCalls = [];
  await wait(600_000);
  expect(mockCalls.filter((c) => c === 'pulse').length).toBeLessThanOrEqual(10);
  expect(mockCalls.length).toBeLessThanOrEqual(20);
});
