/** Late matches go on top of a list nobody has touched, and below one somebody has. */
import * as React from 'react';
import { useSongSearch } from '../SongPicker';

const { window } = new (jest.requireActual('jsdom').JSDOM)('');
Object.assign(globalThis, { document: window.document, HTMLIFrameElement: window.HTMLIFrameElement, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = jest.requireActual('react-dom/client');

const mockTrack = (id: string) => ({ id, title: id, artist: 'x', album: '' });
let mockFinish: () => void;
jest.mock('@/music', () => ({
  sameTrack: (t: { title: string }) => t.title,
  stopPreview: () => {},
  music: {
    search: (_: string, o: { onFirst: (t: unknown[]) => void }) => {
      o.onFirst([mockTrack('a'), mockTrack('b')]);
      return new Promise((done) => (mockFinish = () => done([mockTrack('late'), mockTrack('a'), mockTrack('b')])));
    },
  },
}));
jest.mock('react-native-keyboard-controller', () => ({}));
jest.mock('react-native-safe-area-context', () => ({}));
jest.mock('expo-haptics', () => ({}));
jest.mock('../Field', () => ({}));
jest.mock('../print', () => ({}));
jest.mock('../SongCard', () => ({}));

let picker: ReturnType<typeof useSongSearch>;
function Box() {
  const p = useSongSearch();
  React.useEffect(() => void (picker = p));
  return null;
}
const ids = (list?: { id: string }[]) => list?.map((t) => t.id);

test.each([false, true])('touched: %s', async (touched) => {
  jest.useFakeTimers();
  const root = createRoot(document.createElement('div'));
  await React.act(async () => root.render(<Box />));
  await React.act(async () => picker.setQuery('something'));
  picker.touch(); // before there's a list: doesn't count
  await React.act(async () => void (await jest.advanceTimersByTimeAsync(400)));
  expect(picker.search).toMatchObject({ state: 'done', looking: true });
  if (touched) picker.touch();
  await React.act(async () => mockFinish());
  const s = picker.search as Extract<typeof picker.search, { state: 'done' }>;
  expect([ids(s.results), ids(s.more)]).toEqual(touched ? [['a', 'b'], ['late']] : [['late', 'a', 'b'], undefined]);
  expect(s.looking).toBeFalsy();
  await React.act(async () => root.unmount());
  jest.useRealTimers();
});
