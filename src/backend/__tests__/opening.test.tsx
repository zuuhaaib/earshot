/**
 * Opening the app: what it asks the server, in what order, and that nobody lands on the login screen by mistake.
 * The real login, data and tab-bar code, with a pretend server that takes a moment to answer anything.
 */
import * as mockReact from 'react';
import TabsLayout from '@/app/(tabs)/_layout';
import * as data from '@/data';
import { useCloudSessionSync } from '../sync';

const { useApi, useLive, usePulse, useSession, DataProvider } = data;
const { window } = new (jest.requireActual('jsdom').JSDOM)('');
Object.assign(globalThis, { document: window.document, HTMLIFrameElement: window.HTMLIFrameElement, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = jest.requireActual('react-dom/client');
const { act } = mockReact;

const mockLatency = 400;
const FONTS = 250;
const ME = { id: '00000000-0000-4000-8000-000000000001', name: 'Me', handle: 'me', homeCity: 'Toronto' };

let mockCalls: { fn: string; at: number }[] = [];
let mockOpenedAt = 0;
let mockLogin: () => { data: { session: unknown }; error: unknown } = () => ({ data: { session: { user: { id: ME.id } } }, error: null });
let mockAnswer: (fn: string) => { data: unknown; error: unknown } = () => ({ data: null, error: null });
let mockWent: string | null = null;
let mockNearbyAt = 0;

jest.mock('../config', () => ({ ...jest.requireActual('../config'), cloudConfigured: () => true }));
jest.mock('expo-sqlite/localStorage/install', () => ({}));
jest.mock('expo-apple-authentication', () => ({}));
jest.mock('expo-auth-session', () => ({}));
jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: () => {} }));
jest.mock('expo-haptics', () => ({}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('@supabase/supabase-js', () => ({
  isAuthRetryableFetchError: (e: { name?: string } | null) => e?.name === 'AuthRetryableFetchError',
  createClient: () => ({
    rpc: async (fn: string) => {
      mockCalls.push({ fn, at: Date.now() - mockOpenedAt });
      await new Promise((r) => setTimeout(r, mockLatency));
      return mockAnswer(fn);
    },
    auth: {
      getSession: async () => mockLogin(),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      startAutoRefresh() {},
      stopAutoRefresh() {},
    },
  }),
}));
jest.mock('../live', () => ({
  listenToServer: (_: string[], __: unknown, onState: (live: boolean) => void) => {
    setTimeout(() => onState(true), 600);
    return () => {};
  },
}));
jest.mock('../push', () => ({ usePush: () => {} }));
jest.mock('@/lastfm/sync', () => ({ useLastfmSync: () => {} }));
jest.mock('@/spotify/sync', () => ({ useSpotifySync: () => {} }));
jest.mock('@/data/local/LocalApi', () => ({}));
jest.mock('@/data/local/expoDriver', () => ({}));
jest.mock('@/data/local/expoSecurity', () => ({}));
jest.mock('@/ui/print', () => ({ Paper: () => null, Txt: () => null, MarkerLoop: () => null }));
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => mockReact.useEffect(effect, [effect]),
  Redirect: ({ href }: { href: string }) => {
    mockReact.useEffect(() => void (mockWent = href), [href]);
    return null;
  },
}));
jest.mock('expo-router/js-tabs', () => {
  function Tabs({ tabBar }: { tabBar: (p: unknown) => unknown }) {
    return [
    mockReact.createElement(MockNearby, { key: 'nearby' }),
    mockReact.createElement(mockReact.Fragment, { key: 'bar' }, tabBar({ state: { routes: [], index: 0 }, navigateToTab: () => {} }) as mockReact.ReactNode),
    ];
  }
  Tabs.Screen = function Screen() {
    return null;
  };
  return { Tabs };
});

/** Stands in for the Nearby tab: the same loads, the same first beat. */
function MockNearby() {
  useSession();
  const { data: near } = useLive((a) => a.getNearby(), ['nearby', 'session']);
  useLive((a) => a.getFriends(), ['nearby', 'inbox', 'session']);
  usePulse(15_000, 30_000);
  mockReact.useEffect(() => {
    if (near) mockNearbyAt ||= Date.now() - mockOpenedAt;
  }, [near]);
  return null;
}
function Sync() {
  useCloudSessionSync(useApi());
  return null;
}
/** The root layout's own order: fonts, and only then the screens. */
function App() {
  const [fonts, setFonts] = mockReact.useState(false);
  mockReact.useEffect(() => {
    (data as { startEarly?: () => void }).startEarly?.();
    setTimeout(() => setFonts(true), FONTS);
  }, []);
  return fonts ? (
    <DataProvider>
      <Sync />
      <TabsLayout />
    </DataProvider>
  ) : null;
}

let root: { render: (e: unknown) => void; unmount: () => void };
/** In small steps: what's on screen only catches up between them. */
const wait = async (ms: number) => {
  for (let t = 0; t < ms; t += 50) await act(async () => void (await jest.advanceTimersByTimeAsync(50)));
};
async function open() {
  delete (globalThis as { __earshotApi?: unknown }).__earshotApi;
  mockCalls = [];
  mockWent = null;
  mockNearbyAt = 0;
  mockOpenedAt = Date.now();
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(<App />));
}
const asked = () => mockCalls.map((c) => c.fn).sort();
const online = (fn: string) => ({
  data: fn === 'get_session' ? { me: ME, sharing: true, areaId: 'to-annex', areaSource: 'gps', nowPlaying: null, needsProfile: false, member: true } : fn === 'get_nearby' ? [] : null,
  error: null as unknown,
});

beforeEach(() => {
  jest.useFakeTimers();
  mockAnswer = online;
  mockLogin = () => ({ data: { session: { user: { id: ME.id } } }, error: null });
});
afterEach(async () => {
  await act(async () => root.unmount());
  jest.useRealTimers();
});

test('asks who you are once, and Nearby comes straight after', async () => {
  await open();
  await wait(5000);
  expect(asked()).toEqual(['get_friends', 'get_inbox_badge', 'get_nearby', 'get_session']);
  expect(mockNearbyAt).toBeLessThanOrEqual(2 * mockLatency + 50); // two answers, one after the other; the fonts loaded meanwhile
  await wait(40_000);
  expect(asked()).toContain('pulse'); // the usual beat carries on
});

test('logged out: the welcome screen, without asking the server anything', async () => {
  mockLogin = () => ({ data: { session: null }, error: null });
  await open();
  await wait(1000);
  expect(mockWent).toBe('/welcome');
  expect(asked()).toEqual([]);
});

test('a login that has really ended goes to the welcome screen', async () => {
  mockLogin = () => ({ data: { session: null }, error: { name: 'AuthApiError', status: 400, message: 'Invalid Refresh Token' } });
  await open();
  await wait(1000);
  expect(mockWent).toBe('/welcome');
});

test('offline with a login that needs renewing: waits, and carries on once back', async () => {
  const fine = mockLogin;
  mockLogin = () => ({ data: { session: null }, error: { name: 'AuthRetryableFetchError', message: 'Network request failed' } });
  await open();
  await wait(10_000);
  expect(mockWent).toBeNull();
  mockLogin = fine;
  await wait(4000);
  expect(mockWent).toBeNull();
  expect(mockNearbyAt).toBeGreaterThan(0);
});

test('offline when it opens: keeps asking until it gets through', async () => {
  mockAnswer = () => ({ data: null, error: { message: 'Network request failed' } });
  await open();
  await wait(10_000);
  expect([mockWent, mockNearbyAt]).toEqual([null, 0]);
  mockAnswer = online;
  await wait(4000);
  expect(mockNearbyAt).toBeGreaterThan(0);
});
