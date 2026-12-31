/** "No signal" is for a phone that's lost its internet, not one whose battery saver cut earshot off while it was away. */
import * as mockReact from 'react';
import { reloadEverything } from '@/data';
import { Offline } from '../Offline';

const { window } = new (jest.requireActual('jsdom').JSDOM)('<div id="root"></div>');
Object.assign(globalThis, { window, document: window.document, HTMLIFrameElement: window.HTMLIFrameElement, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = jest.requireActual('react-dom/client');
const { act } = mockReact;

type Kids = { children?: mockReact.ReactNode };
let mockSetNet: (net: object) => void;
let mockAppState: (s: string) => void;

jest.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, fn: (s: string) => void) => {
      mockAppState = fn;
      return { remove: () => {} };
    },
  },
  Modal: ({ visible, children }: Kids & { visible: boolean }) => (visible ? children : null),
  View: ({ children }: Kids) => children ?? null,
}));
jest.mock('expo-network', () => ({
  useNetworkState: () => {
    const [net, setNet] = mockReact.useState({});
    mockSetNet = setNet;
    return net;
  },
}));
jest.mock('@/backend/config', () => ({ cloudConfigured: () => true }));
jest.mock('@/data', () => ({ reloadEverything: jest.fn() }));
jest.mock('@/theme', () => ({ colors: {} }));
jest.mock('../print', () => {
  const Words = ({ children }: Kids) => children ?? null;
  return { Card: Words, Paper: Words, Txt: Words };
});

const shown = () => document.getElementById('root')!.textContent!.includes('No signal');
const net = (up: boolean) => act(async () => mockSetNet({ isConnected: up, isInternetReachable: up }));
const app = (s: string) => act(async () => mockAppState(s));
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

it('waits two seconds on screen, and never counts time in the background', async () => {
  jest.useFakeTimers();
  const root = createRoot(document.getElementById('root'));
  await act(async () => root.render(<Offline />));

  // Google's page is in front, battery saver cuts us off, then we're back
  await app('background');
  await net(false);
  await wait(30_000);
  await app('active');
  expect(shown()).toBe(false);
  await wait(300);
  await net(true);
  await wait(5000);
  expect(shown()).toBe(false);
  expect(reloadEverything).not.toHaveBeenCalled();

  // cut off just before leaving
  await net(false);
  await wait(1000);
  await app('background');
  await wait(30_000);
  await app('active');
  expect(shown()).toBe(false);

  // really gone: it shows, stays through a trip away, and reloads once when it's back
  await wait(2100);
  expect(shown()).toBe(true);
  await app('background');
  await app('active');
  expect(shown()).toBe(true);
  await net(true);
  expect(shown()).toBe(false);
  expect(reloadEverything).toHaveBeenCalledTimes(1);

  await act(async () => root.unmount());
  jest.useRealTimers();
});
