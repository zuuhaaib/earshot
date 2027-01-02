/** The home picker shows one list at a time and folds to a line once there's a home. */
import * as mockReact from 'react';
import { HomePicker } from '../HomePicker';

const { window } = new (jest.requireActual('jsdom').JSDOM)('<div id="root"></div>');
Object.assign(globalThis, { window, document: window.document, HTMLIFrameElement: window.HTMLIFrameElement, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = jest.requireActual('react-dom/client');
const { act } = mockReact;

type Kids = { children?: mockReact.ReactNode };
const mockButton = ({ label, onPress, children }: Kids & { label?: string; onPress?: () => void }) => mockReact.createElement('button', { onClick: onPress }, label ?? children);
jest.mock('react-native', () => ({ View: ({ children }: Kids) => children ?? null, Pressable: (p: object) => mockButton(p) }));
jest.mock('expo-haptics', () => ({ selectionAsync: async () => {} }));
jest.mock('@/data/locate', () => ({ locateHome: async () => ({ ok: true, home: 'Austin, Texas' }) }));
jest.mock('@/theme', () => ({ colors: {} }));
jest.mock('../Field', () => ({ Field: () => null }));
jest.mock('../print', () => ({
  InkLink: (p: object) => mockButton(p),
  PosterButton: (p: object) => mockButton(p),
  Stamp: ({ children }: Kids) => children,
  Txt: ({ children }: Kids) => children,
}));

const picked = jest.fn();
function Page({ from, lockCountry }: { from: string | null; lockCountry?: boolean }) {
  const [home, setHome] = mockReact.useState(from);
  return <HomePicker home={home} lockCountry={lockCountry} onChange={(h) => (picked(h), setHome(h))} />;
}
let root: { render: (n: mockReact.ReactNode) => void; unmount: () => void };
const open = async (from: string | null, lockCountry?: boolean) => {
  root = createRoot(window.document.getElementById('root'));
  await act(async () => root.render(<Page from={from} lockCountry={lockCountry} />));
};
const buttons = () => [...window.document.querySelectorAll('button')].map((b: { textContent: string }) => b.textContent);
const tap = (label: string) => act(async () => [...window.document.querySelectorAll('button')].find((b: { textContent: string }) => b.textContent === label).click());

beforeEach(() => picked.mockClear());
afterEach(() => act(async () => root.unmount()));

test('signing up: each list gives way to the next, then it all folds', async () => {
  await open(null);
  expect(buttons()).toEqual(['use where I am', 'pick from a list']);
  await tap('pick from a list');
  expect(buttons()).toContain('Brazil');
  await tap('Canada');
  expect(buttons()).toContain('Ontario');
  expect(buttons()).not.toContain('Brazil');
  await tap('Ontario');
  expect(buttons()).toContain('Ottawa');
  expect(buttons()).not.toContain('Quebec');
  await tap('Ottawa');
  expect(picked).toHaveBeenCalledWith('Ottawa, Ontario');
  expect(buttons()).toEqual(['change']);
  await tap('change');
  expect(buttons()).toEqual(['use where I am', 'pick from a list']);
});

test('where you are folds it straight away', async () => {
  await open(null);
  await tap('use where I am');
  expect(picked).toHaveBeenCalledWith('Austin, Texas');
  expect(buttons()).toEqual(['change']);
});

test('moving home starts open, and never offers another country by hand', async () => {
  await open('Ottawa, Ontario', true);
  await tap('pick from a list');
  expect(buttons()).toContain('Ottawa');
  expect(buttons().filter((b) => b === 'change')).toHaveLength(1); // the province, not the country
  await tap('change');
  expect(buttons()).toContain('Quebec');
  expect(buttons()).not.toContain('Brazil');
});
