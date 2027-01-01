import { linkPlace, lookUp, songsPage, tapeLink } from '../tapes';

test('finds the playlist in what was pasted, and drops the rest of the link', () => {
  const spotify = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M';
  expect(tapeLink(`${spotify}?si=abc123&pt=letmein`)).toBe(spotify);
  expect(tapeLink(`listen to this: ${spotify}?si=abc\nsent from my phone`)).toBe(spotify);
  expect(tapeLink(spotify.replace('.com/', '.com/intl-fr/'))).toBe(spotify);
  expect(tapeLink('https://spotify.link/AbCdEf1234')).toBe('https://spotify.link/AbCdEf1234');
  const apple = 'https://music.apple.com/ca/playlist/%C3%A9t%C3%A9/pl.u-abc123XYZ';
  expect(tapeLink(`${apple}?ls=1`)).toBe(apple);
  expect(tapeLink('https://music.apple.com/ca/playlist/été/pl.u-abc123XYZ')).toBe(apple);
});

test('turns away anything else', () => {
  for (const bad of [
    '',
    'my playlist',
    'https://open.spotify.com/track/37i9dQZF1DXcBWIGoYBM5M',
    'https://open.spotify.com.evil.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    'https://music.apple.com/ca/album/souvlaki/123456',
    'https://music.apple.com/library/playlist/p.abc123',
    'https://music.youtube.com/playlist?list=PLabcdefghij_-1',
  ])
    expect(tapeLink(bad)).toBeNull();
});

test('says where it opens', () => {
  expect(['https://spotify.link/a', 'https://music.apple.com/a'].map(linkPlace)).toEqual(['Spotify', 'Apple Music']);
});

test('opens the list of songs where the service has a page for it', () => {
  expect(songsPage('https://open.spotify.com/playlist/abc')).toBe('https://open.spotify.com/embed/playlist/abc');
  expect(songsPage('https://music.apple.com/ca/playlist/x/pl.u-abc')).toBe('https://embed.music.apple.com/ca/playlist/x/pl.u-abc');
  expect(songsPage('https://spotify.link/abc')).toBeNull();
});

test('looks up the name and cover, and tells a private playlist from a bad connection', async () => {
  const link = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M';
  const answer = (status: number, body: unknown = {}) => (global.fetch = jest.fn(async () => ({ ok: status < 400, status, json: async () => body })) as never);
  answer(200, { title: ' late bus ', thumbnail_url: 'https://i.scdn.co/a' });
  expect(await lookUp(link)).toEqual({ title: 'late bus', cover: 'https://i.scdn.co/a' });
  expect(global.fetch).toHaveBeenCalledWith(`https://open.spotify.com/oembed?url=${encodeURIComponent(link)}`, expect.anything());
  answer(404);
  expect(await lookUp(link)).toBe('private');
  answer(503);
  expect(await lookUp(link)).toBeNull();
  global.fetch = jest.fn(async () => Promise.reject(new Error('offline'))) as never;
  expect(await lookUp(link)).toBeNull();
});
