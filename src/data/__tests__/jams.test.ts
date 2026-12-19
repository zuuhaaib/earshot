import { isJamLink, listenLinks } from '../jams';

test('takes only Spotify Jam invites', () => {
  for (const ok of ['https://spotify.link/AbCdEf1234', ' https://spotify.link/AbCdEf1234/ ', 'https://open.spotify.com/socialsession/9xYz12AbCd?si=abc_1']) expect(isJamLink(ok)).toBe(true);
  for (const bad of ['https://open.spotify.com/track/abc123', 'http://spotify.link/AbCdEf1234', 'https://evil.com/spotify.link/AbCdEf', 'spotify.link/AbCdEf1234', 'https://spotify.link/AbCdEf1234 extra', ''])
    expect(isJamLink(bad)).toBe(false);
});

test('sends Apple Music straight to the song when it knows it', () => {
  expect(listenLinks({ id: 'itunes:42', sourceId: '42', title: 'Alison', artist: 'Slowdive' }).apple).toBe('https://music.apple.com/song/42');
  expect(listenLinks({ id: 'slowdive-alison', sourceId: 'x', title: 'Alison', artist: 'Slowdive' }).spotify).toBe('https://open.spotify.com/search/Alison%20Slowdive');
});
