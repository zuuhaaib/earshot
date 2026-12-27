/** A jam's messages are drawn again only when they change: not for every letter typed, or every refresh. */
import * as mockReact from 'react';
import JamRoom from '@/app/jam/[id]';
import { DataProvider } from '@/data';

const { window } = new (jest.requireActual('jsdom').JSDOM)('');
Object.assign(globalThis, { document: window.document, HTMLIFrameElement: window.HTMLIFrameElement, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = jest.requireActual('react-dom/client');
const { act } = mockReact;

const person = (id: string) => ({ id, name: `P${id}`, badge: 'P', badgeColor: '#000' });
const message = (n: number) => ({ id: String(n), person: person(String(n % 5)), body: `message ${n}`, at: 0, mine: false, replyTo: null });
const mockJam = { id: '1', name: 'Jam', link: 'x', host: person('0'), mine: false, startedAt: 0, playing: null, here: [person('0')], messages: Array.from({ length: 200 }, (_, n) => message(n)) };
let mockDrawn = 0;
let mockType: (text: string) => void;
const mockListeners = new Set<() => void>();

jest.mock('@/backend/config', () => ({ cloudConfigured: () => true }));
jest.mock('@/backend/accounts', () => ({}));
jest.mock('@/backend/live', () => ({}));
jest.mock('@/data/local/LocalApi', () => ({}));
jest.mock('@/data/local/expoDriver', () => ({}));
jest.mock('@/data/local/expoSecurity', () => ({}));
jest.mock('@/data/cloud/CloudApi', () => ({
  CloudApi: class {
    getJam = async () => JSON.parse(JSON.stringify(mockJam)); // a fresh copy each time, like the server's
    subscribe = (_: string, heard: () => void) => (mockListeners.add(heard), () => mockListeners.delete(heard));
  },
}));
jest.mock('expo-router', () => ({
  router: {},
  useLocalSearchParams: () => ({ id: '1' }),
  useFocusEffect: (effect: () => void | (() => void)) => mockReact.useEffect(effect, [effect]),
}));
jest.mock('expo-haptics', () => ({}));
jest.mock('react-native', () => {
  const Box = ({ children }: { children?: mockReact.ReactNode }) => children ?? null;
  return {
    ...{ View: Box, Text: Box, Pressable: Box, ScrollView: Box, Modal: () => null, Linking: {} },
    TextInput: ({ onChangeText }: { onChangeText: (t: string) => void }) => ((mockType = onChangeText), null),
  };
});
jest.mock('react-native-keyboard-controller', () => ({ KeyboardAvoidingView: ({ children }: { children: mockReact.ReactNode }) => children }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('@/theme', () => ({ colors: {}, fonts: {}, tilt: () => 0 }));
jest.mock('@/ui/print', () => Object.fromEntries(['Card', 'Heading', 'Paper', 'Txt'].map((n) => [n, ({ children }: { children?: mockReact.ReactNode }) => children ?? null]).concat([['PinBadge', () => null], ['PosterButton', () => null]])));
jest.mock('@/ui/Field', () => ({ BackLink: () => null }));
jest.mock('@/ui/Sheet', () => ({ Sheet: () => null }));
jest.mock('@/ui/Skeleton', () => ({ SkeletonRows: () => null }));
jest.mock('@/ui/Sleeve', () => ({ Sleeve: () => null }));
jest.mock('@/ui/Slip', () => {
  const slip = () => {};
  return { useSlip: () => slip };
});
jest.mock('@/ui/SongPicker', () => ({ ago: () => 'just now' }));
jest.mock('@/ui/Swipeable', () => ({ Swipeable: ({ children }: { children: mockReact.ReactNode }) => (mockDrawn++, children) }));

test('how many messages each thing redraws', async () => {
  const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
  const drawnBy = async (event: () => void) => {
    mockDrawn = 0;
    await act(async () => event());
    await settle();
    return mockDrawn;
  };
  const root = createRoot(document.createElement('div'));
  expect(await drawnBy(() => root.render(<DataProvider><JamRoom /></DataProvider>))).toBeGreaterThanOrEqual(200);
  const refresh = () => mockListeners.forEach((heard) => heard());
  expect(await drawnBy(() => mockType('h'))).toBe(0);
  expect(await drawnBy(refresh)).toBe(0);
  mockJam.messages.push(message(200));
  expect(await drawnBy(refresh)).toBe(1);
  await act(async () => root.unmount());
});
