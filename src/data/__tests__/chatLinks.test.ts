import { splitLinks } from '../chatLinks';

const links = (s: string) => splitLinks(s).flatMap((p) => (p.link ? [p.link] : []));
const urls = (s: string) => links(s).map((l) => l.url);

test('finds links and leaves every character of the message in place', () => {
  const said = 'ok listen: https://open.spotify.com/track/1?si=a, then youtu.be/xyz. (www.example.com) bye';
  expect(urls(said)).toEqual(['https://open.spotify.com/track/1?si=a', 'https://youtu.be/xyz', 'https://www.example.com']);
  expect(splitLinks(said).map((p) => p.text).join('')).toBe(said);
  expect(urls('https://en.wikipedia.org/wiki/Low_(album)')).toEqual(['https://en.wikipedia.org/wiki/Low_(album)']);
});

test('ordinary writing is not a link', () => {
  for (const s of ['and/or', 'ok.so anyway', 'wait...what', '10/10', 'me@example.com', 'me@example.com/x', 'javascript://example.com/x', 'tel:123', 'https://', 'http://localhost/x'])
    expect(urls(s)).toEqual([]);
});

test('only the real place counts as known', () => {
  const known = (s: string) => links(s).map((l) => [l.host, l.known]);
  expect(known('https://artist.bandcamp.com/album/x HTTPS://YouTube.com/watch?v=1')).toEqual([['artist.bandcamp.com', true], ['youtube.com', true]]);
  expect(known('https://spotify.com.evil.net/login')).toEqual([['spotify.com.evil.net', false]]);
  expect(known('https://notspotify.com/x')).toEqual([['notspotify.com', false]]);
  // dressed up as somewhere else: not tappable at all
  expect(urls('https://spotify.com@evil.net/x')).toEqual([]);
  expect(urls('https://spotify.com\\@evil.net/x')).toEqual([]);
  expect(urls('https://spоtify.com/x')).toEqual([]); // a Cyrillic "о"
});
