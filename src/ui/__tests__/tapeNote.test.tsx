/** The playlists heads-up on Nearby: there until it's answered, then gone for good. */
import * as mockReact from 'react';
import { router } from 'expo-router';
import { TapeNote } from '../TapeNote';

const { window } = new (jest.requireActual('jsdom').JSDOM)('<div id="root"></div>');
Object.assign(globalThis, { window, document: window.document, HTMLIFrameElement: window.HTMLIFrameElement, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = jest.requireActual('react-dom/client');
const { act } = mockReact;

type Kids = { children?: mockReact.ReactNode };
const mockSeen = new Set<string>();
jest.mock('react-native', () => ({ View: ({ children }: Kids) => children ?? null }));
jest.mock('@/data/once', () => ({ seen: async (k: string) => mockSeen.has(k), markSeen: async (k: string) => !!mockSeen.add(k) }));
jest.mock('@/theme', () => ({ colors: {} }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../HangoutCard', () => ({ HangoutArt: () => null }));
jest.mock('../print', () => ({
  Card: ({ children }: Kids) => children,
  Txt: ({ children }: Kids) => children,
  PosterButton: ({ label, onPress }: { label: string; onPress: () => void }) => mockReact.createElement('button', { onClick: onPress }, label),
}));

let root: { render: (n: mockReact.ReactNode) => void; unmount: () => void } | undefined;
const close = () => act(async () => root?.unmount());
/** Open Nearby afresh. */
const open = async (hopFirst = false) => {
  await close();
  root = createRoot(window.document.getElementById('root'));
  await act(async () => root!.render(<TapeNote meId="a" hopFirst={hopFirst} />));
};
const button = (label: string) => [...window.document.querySelectorAll('button')].find((b: { textContent: string }) => b.textContent === label);

beforeEach(() => {
  mockSeen.clear();
  jest.clearAllMocks();
});
afterAll(close);

test.each([
  ['dismiss', 0],
  ['see the playlists', 1],
])('%s: gone now and next time', async (label, opened) => {
  await open();
  await act(async () => button(label).click());
  expect(button(label)).toBeUndefined();
  expect(router.push).toHaveBeenCalledTimes(opened);
  await open();
  expect(button(label)).toBeUndefined();
});

test('left alone, it’s there again next time', async () => {
  await open();
  await open();
  expect(button('dismiss')).toBeDefined();
});

test('waits for the room hopping one', async () => {
  await open(true);
  expect(button('dismiss')).toBeUndefined();
  mockSeen.add('hop-note.a');
  await open(true);
  expect(button('dismiss')).toBeDefined();
});
