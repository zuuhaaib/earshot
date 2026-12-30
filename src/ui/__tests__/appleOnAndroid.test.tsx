/** Android has no Apple button, so someone who signed up with Apple gets in with an emailed code and a new password. */
import * as mockReact from 'react';
import { Platform } from 'react-native';
import { finishReset, sendReset } from '@/backend/accounts';
import { CloudLogin } from '../CloudAuth';

const { window } = new (jest.requireActual('jsdom').JSDOM)('<div id="root"></div>');
Object.assign(globalThis, { window, document: window.document, HTMLIFrameElement: window.HTMLIFrameElement, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = jest.requireActual('react-dom/client');
const { act } = mockReact;

type Kids = { children?: mockReact.ReactNode };
type Press = { label: string; onPress?: () => void };
type Input = { label: string; value: string; onChangeText: (v: string) => void };
const mockFields: Record<string, Input> = {};
const mockButtons: Record<string, Press> = {};

jest.mock('react-native', () => ({ Platform: { OS: 'android' }, View: ({ children }: Kids) => children ?? null }));
jest.mock('expo-apple-authentication', () => ({}));
jest.mock('expo-haptics', () => ({ notificationAsync: async () => {}, NotificationFeedbackType: {} }));
jest.mock('@/data', () => ({ useApi: () => ({ adoptAccount: async () => {} }) }));
jest.mock('@/backend/accounts', () => ({
  CloudError: class extends Error {},
  cloudWords: String,
  looksLikeEmail: (s: string) => s.includes('@'),
  appleAvailable: async () => false,
  sendReset: jest.fn(async () => {}),
  finishReset: jest.fn(async () => ({ id: 'me' })),
}));
jest.mock('../Agree', () => ({}));
jest.mock('../Field', () => ({
  Field: (p: Input) => {
    mockFields[p.label] = p;
    return null;
  },
}));
jest.mock('../print', () => {
  const Words = ({ children }: Kids) => children ?? null;
  const Press = (p: Press) => {
    mockButtons[p.label] = p;
    return p.label;
  };
  return { Txt: Words, Heading: Words, Card: Words, InkLink: Press, PosterButton: Press };
});

const tap = (label: string) => act(async () => mockButtons[label].onPress?.());
const type = (label: string, v: string) => act(async () => mockFields[label].onChangeText(v));

test('gets back into the same account', async () => {
  const done = jest.fn();
  const el = window.document.getElementById('root');
  const root = createRoot(el);
  await act(async () => root.render(<CloudLogin onDone={done} />));
  await tap('I signed up with Apple');
  expect(el.textContent).toContain('privaterelay.appleid.com');
  await type('Email', 'sam@example.com');
  await tap('email me a code');
  expect(sendReset).toHaveBeenCalledWith('sam@example.com');
  await type('Code from the email', '123456');
  await type('New password', 'longenough');
  await tap('confirm');
  expect(finishReset).toHaveBeenCalledWith('sam@example.com', '123456', 'longenough');
  expect(done).toHaveBeenCalledWith({ id: 'me' });
  await act(async () => root.unmount()); // stops the resend countdown
});

test('forgot password keeps its own words, and iPhones don’t get the link', async () => {
  const el = window.document.createElement('div');
  await act(async () => createRoot(el).render(<CloudLogin onDone={() => {}} />));
  await tap('forgot password');
  expect(el.textContent).toContain('forgot it. happens.');
  Platform.OS = 'ios';
  const phone = window.document.createElement('div');
  await act(async () => createRoot(phone).render(<CloudLogin onDone={() => {}} />));
  expect(phone.textContent).not.toContain('signed up with Apple');
});
