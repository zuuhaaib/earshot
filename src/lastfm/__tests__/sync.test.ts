/** Unlinking while a check is under way, here or on another phone: its answer must not put a song on. */
import type { EarshotApi } from '@/data';
import { checkLastfm, connectLastfm, disconnectLastfm } from '../sync';
import * as client from '../client';

jest.mock('react-native', () => ({ AppState: { currentState: 'active' }, Platform: { OS: 'ios' } }));
jest.mock('@/spotify/sync', () => ({ spotifyNow: () => ({ status: 'off' }) }));
jest.mock('@/music', () => ({ music: { search: async () => [] } }));
jest.mock('../client', () => ({ LastfmError: class extends Error {}, connect: jest.fn(async (_: string, n: string) => n), connectedAs: jest.fn(), disconnect: jest.fn(async () => {}), nowPlaying: jest.fn() }));
const { connectedAs, nowPlaying } = jest.mocked(client);

const song = (title: string) => ({ key: title, title, artist: 'A', album: '', artworkUrl: 'https://lastfm.freetls.fastly.net/i/u/300x300/x.jpg' });
const setNowPlaying = jest.fn(async () => {});
const api = { getSession: async () => ({ me: { id: 'me' }, nowPlaying: null }), setNowPlaying } as unknown as EarshotApi;

beforeEach(async () => {
  nowPlaying.mockResolvedValue(null);
  connectedAs.mockResolvedValue('ana');
  await connectLastfm(api, 'me', 'ana');
  setNowPlaying.mockClear();
});

test('puts the song on while the link stands', async () => {
  nowPlaying.mockResolvedValue(song('one'));
  await checkLastfm(api, 'me');
  expect(setNowPlaying).toHaveBeenCalledTimes(1);
});

test('unlinked on another phone: nothing goes on, and it stops asking', async () => {
  nowPlaying.mockResolvedValue(song('two'));
  connectedAs.mockResolvedValue(null);
  await checkLastfm(api, 'me');
  nowPlaying.mockClear();
  await checkLastfm(api, 'me');
  expect(nowPlaying).not.toHaveBeenCalled();
  expect(setNowPlaying).not.toHaveBeenCalled();
});

test('unlinked here while Last.fm was answering: nothing goes on', async () => {
  nowPlaying.mockImplementation(async () => {
    await disconnectLastfm('me');
    return song('three');
  });
  await checkLastfm(api, 'me');
  expect(setNowPlaying).not.toHaveBeenCalled();
});
