// The lastfm-sync function's reading of Last.fm and its matching against iTunes.
//
//   npm run test:server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickTrack, readJustPlayed, readNowPlaying } from '../functions/lastfm-sync/index.ts';

const answer = (attr, image = 'https://lastfm-img.freetls.fastly.net/i/u/300x300/abc.jpg') => ({
  recenttracks: { track: [{ name: 'Regulate', artist: { '#text': 'Racing Mount Pleasant' }, album: { '#text': 'Grip' }, image: [{ '#text': image }], '@attr': attr }] },
});
const itunesCopy = { id: 'itunes:9', sourceId: '9', title: 'Regulate (Live)', artist: 'Racing Mount Pleasant', album: 'Grip', year: 2025, genre: 'Rock', artworkUrl: 'https://is1-ssl.mzstatic.com/a.jpg', previewUrl: null };

test('only a song marked as playing right now counts', () => {
  assert.equal(readNowPlaying(answer(undefined)), null, 'finished earlier');
  assert.equal(readNowPlaying({ recenttracks: { track: [] } }), null);
  assert.equal(readNowPlaying(answer({ nowplaying: 'true' })).key, 'racing mount pleasant|regulate');
});

test('a song counts as just finished only if it started in the last quarter of an hour', () => {
  const now = Date.UTC(2026, 11, 31, 18, 0);
  const at = (mins) => {
    const json = answer(undefined);
    json.recenttracks.track[0].date = { uts: String((now - mins * 60_000) / 1000) };
    return json;
  };
  assert.equal(readJustPlayed(at(7), now).key, 'racing mount pleasant|regulate');
  assert.equal(readJustPlayed({ recenttracks: { track: at(7).recenttracks.track[0] } }, now).title, 'Regulate', 'one song comes without a list');
  for (const mins of [16, 600, -30]) assert.equal(readJustPlayed(at(mins), now), null, `${mins} minutes ago`);
  for (const json of [answer(undefined), { recenttracks: { track: [] } }, null]) assert.equal(readJustPlayed(json, now), null);
});

test('an iTunes copy wins; otherwise Last.fm’s cover; with no cover, nothing', () => {
  const playing = readNowPlaying(answer({ nowplaying: 'true' }));
  assert.equal(pickTrack(playing, [itunesCopy]).id, 'itunes:9');
  const own = pickTrack(playing, []);
  assert.equal(own.id, 'lastfm:racing-mount-pleasant|regulate');
  assert.equal(own.artworkUrl, 'https://lastfm-img.freetls.fastly.net/i/u/300x300/abc.jpg');
  const star = readNowPlaying(answer({ nowplaying: 'true' }, 'https://lastfm.freetls.fastly.net/i/u/2a96cbd8b46e442fc41c2b86b821562f.png'));
  assert.equal(pickTrack(star, []), null);
});

test('songs in any alphabet match themselves and nothing else', () => {
  const on = (artist, title) => ({ key: `${artist}|${title}`.toLowerCase(), artist, title, album: '', artworkUrl: 'https://lastfm-img.freetls.fastly.net/i/u/300x300/abc.jpg' });
  const copy = (id, artist, title) => ({ ...itunesCopy, id, artist, title });
  assert.equal(pickTrack(on('فيروز', 'نسم علينا الهوا'), [copy('itunes:1', 'Adele', 'Hello')]).id, 'lastfm:فيروز|نسم-علينا-الهوا', 'not Adele, and an id of its own');
  assert.equal(pickTrack(on('宇多田ヒカル', '光'), [copy('itunes:1', '宇多田ヒカル', '初恋'), copy('itunes:2', '宇多田ヒカル', '光')]).id, 'itunes:2');
  assert.equal(pickTrack(on('!!!', 'Must Be the Moon'), [copy('itunes:1', 'Adele', 'Must Be the Moon'), copy('itunes:2', '!!!', 'Must Be the Moon')]).id, 'itunes:2');
  assert.equal(pickTrack(on('Beyonce', 'Halo'), [copy('itunes:2', 'Beyoncé', 'Halo')]).id, 'itunes:2');
});

test('top artists come back in order, trimmed, at most fifty, whatever shape Last.fm sends', async () => {
  const { readTopArtists } = await import('../functions/lastfm-sync/index.ts');
  const many = Array.from({ length: 60 }, (_, i) => ({ name: ` Artist ${i} ` }));
  assert.deepEqual(readTopArtists({ topartists: { artist: [{ name: 'Big Thief' }, { name: '' }, { name: 'Alvvays' }] } }), ['Big Thief', 'Alvvays']);
  assert.deepEqual(readTopArtists({ topartists: { artist: { name: 'Only One' } } }), ['Only One']);
  assert.equal(readTopArtists({ topartists: { artist: many } }).length, 50);
  assert.equal(readTopArtists({ topartists: { artist: many } })[0], 'Artist 0');
  assert.deepEqual(readTopArtists({ error: 6 }), []);
});

/** Run the whole job against pretend Last.fm, Apple and database. `lastfm(user)` answers for Last.fm. */
async function runJob(people, lastfm) {
  const { handle } = await import('../functions/lastfm-sync/index.ts');
  const real = { fetch: globalThis.fetch, log: console.log, error: console.error };
  const seen = { lastfm: 0, apple: 0, set: [], args: [], again: [], errors: [] };
  const queue = [...people];
  const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
  globalThis.Deno = { env: { get: (k) => ({ CRON_SECRET: 's', LASTFM_API_KEY: 'k', SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'x' })[k] } };
  console.log = () => {};
  console.error = (m) => seen.errors.push(m);
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    if (u.host === 'ws.audioscrobbler.com') return (seen.lastfm++, lastfm(u.searchParams.get('user'), reply));
    if (u.host === 'itunes.apple.com') return (seen.apple++, reply({ results: [] }));
    const args = JSON.parse(init.body);
    if (u.pathname.endsWith('/lastfm_due')) return reply(queue.splice(0, args.p_limit));
    if (u.pathname.endsWith('/lastfm_set')) {
      seen.set.push(args.p_id);
      seen.args.push(args);
    }
    if (u.pathname.endsWith('/lastfm_again')) seen.again.push(args);
    return reply(u.pathname.endsWith('/lastfm_top_due') || u.pathname.endsWith('/tracks_to_check') ? [] : null);
  };
  try {
    const res = await handle(new Request('https://x.test', { headers: { 'x-earshot-cron': 's' } }));
    return { ...seen, left: queue.length, report: await res.json() };
  } finally {
    Object.assign(globalThis, { fetch: real.fetch });
    Object.assign(console, { log: real.log, error: real.error });
    delete globalThis.Deno;
  }
}
const crowd = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, user: `u${i}`, key: null, country: 'CA' }));

test('a finished song is used only for people Last.fm never shows one live for, and a live one always wins', async () => {
  const song = (name, extra) => ({ name, artist: { '#text': 'Someone' }, album: { '#text': '' }, image: [{ '#text': 'https://lastfm-img.freetls.fastly.net/a.jpg' }], ...extra });
  const uts = (mins) => ({ date: { uts: String(Math.floor(Date.now() / 1000) - mins * 60) } });
  const on = { '@attr': { nowplaying: 'true' } };
  const songs = { apple: [song('Done', uts(5))], spotify: [song('Done', uts(5))], both: [song('On Now', on), song('Done', uts(5))], stopped: [song('Done', uts(30))] };
  const who = (id, finished, key = null) => ({ id, user: id, key, country: 'CA', finished });
  const r = await runJob([who('apple', true), who('spotify', false), who('both', true), who('stopped', true, 'someone|done')], (user, reply) => reply({ recenttracks: { track: songs[user] } }));
  assert.deepEqual(
    Object.fromEntries(r.args.map((a) => [a.p_id, [a.p_key, a.p_live]])),
    { apple: ['someone|done', false], both: ['someone|on now', true], stopped: [null, undefined] },
  );
});

test('a song on repeat is counted from when each play started', async () => {
  const now = Math.floor(Date.now() / 1000);
  const song = (name, mins) => ({ name, artist: { '#text': 'Someone' }, album: { '#text': '' }, image: [], ...(mins === null ? { '@attr': { nowplaying: 'true' } } : { date: { uts: String(now - mins * 60) } }) });
  const songs = {
    loop: [song('A', null), song('A', 3), song('A', 6), song('B', 9), song('A', 12)],
    apple: [song('A', 3), song('A', 6)],
    once: [song('A', null), song('B', 3)],
    old: [song('A', null), song('A', 3)],
  };
  const ms = (mins) => (now - mins * 60) * 1000;
  const who = (id, since, finished = false) => ({ id, user: id, key: 'someone|a', country: 'CA', finished, since });
  const r = await runJob([who('loop', ms(7)), who('apple', ms(6), true), who('once', ms(7)), who('old', undefined)], (user, reply) => reply({ recenttracks: { track: songs[user] } }));
  assert.deepEqual(Object.fromEntries(r.again.map((a) => [a.p_id, a.p_starts])), { loop: [ms(3), ms(6)], apple: [ms(3)] });
  assert.deepEqual([r.set, r.report.failed], [[], 0]);
});

test('when Last.fm refuses, the run stops and says so in the logs', async () => {
  const r = await runJob(crowd(60), (_user, reply) => reply({ error: 29, message: 'Rate Limit Exceeded' }, 429));
  assert.equal(r.report.refused, true);
  assert.equal(r.lastfm, 4, 'nothing asked after the first four');
  assert.equal(r.left, 40, 'the rest are left for the next run');
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /error 29/);
});

test('one private account doesn’t stop the run, and songs past Apple’s cap wait for the next one', async () => {
  const r = await runJob(crowd(24), (user, reply) =>
    user === 'u0' ? reply({ error: 17, message: 'private' }, 403) : reply({ recenttracks: { track: [{ name: `Song ${user}`, artist: { '#text': 'Someone' }, album: { '#text': '' }, image: [], '@attr': { nowplaying: 'true' } }] } }),
  );
  assert.deepEqual([r.report.checked, r.report.refused, r.report.failed], [24, false, 0]);
  assert.equal(r.apple, 15);
  assert.equal(r.report.held, 8);
  assert.equal(r.set.length, 15, 'the ones held back aren’t marked as seen');
});
