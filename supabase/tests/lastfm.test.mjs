// The server following Last.fm for people who are sharing, so their song keeps
// up while the app is closed.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, MIN, track } from './harness.mjs';

const QW = { p_area: 'to-queen-west', p_source: 'gps' };
const open = async (api, id) =>
  (await api.db.query('select track_id from app.plays where user_id = $1 and ended_at is null', [id])).rows.map((r) => r.track_id);
const plays = async (api, id) => (await api.db.query('select count(*)::int as n from app.plays where user_id = $1', [id])).rows[0].n;

describe('Last.fm, checked by the server', () => {
  test('only people sharing with a linked username are due, and the checking functions are server-only', async () => {
    const api = await freshDb({ seed: false });
    const quiet = await api.signUp({ handle: 'quiet' });
    await api.rpc('set_lastfm', { p_user: 'quietone' }); // linked, but not sharing
    const ana = await api.signUp({ handle: 'ana' });
    await api.rpc('set_area', QW);
    await api.rpc('set_sharing', { p_on: true });
    assert.equal(await api.fails('set_lastfm', { p_user: 'not a name!' }), 'bad-username');
    assert.deepEqual(await api.rpc('lastfm_due', { p_limit: 10 }), [], 'sharing but not linked');
    await api.rpc('set_lastfm', { p_user: 'ana_listens' });

    assert.deepEqual(await api.rpc('lastfm_due', { p_limit: 10 }), [{ id: ana, user: 'ana_listens', key: null, country: 'CA', finished: true, since: 0 }], 'with the iTunes store to look songs up in');
    assert.ok(quiet);

    const may = async (role, fn) => (await api.db.query(`select has_function_privilege('${role}', '${fn}', 'execute') as ok`)).rows[0].ok;
    for (const fn of ['public.lastfm_due(integer)', 'public.lastfm_set(text, text, jsonb, text, boolean, bigint)', 'public.lastfm_again(text, text, text, bigint[])', 'public.lastfm_set_top(text, text[], text[], text, text[])', 'public.lastfm_known(text)']) {
      assert.equal(await may('authenticated', fn), false, `${fn} is not for phones`);
      assert.equal(await may('service_role', fn), true);
    }
    assert.equal(await may('authenticated', 'public.set_lastfm(text)'), true);
  });

  test('listeners are checked every minute, everyone else every ten, spread out', async () => {
    const api = await freshDb({ seed: false });
    const ids = [];
    for (let i = 0; i < 12; i++) {
      ids.push(await api.signUp({ handle: `p${i}` }));
      await api.rpc('set_area', QW);
      await api.rpc('set_sharing', { p_on: true });
      await api.rpc('set_lastfm', { p_user: `listener${i}` });
    }
    const due = async () => (await api.rpc('lastfm_due', { p_limit: 100 })).map((d) => d.id);
    assert.equal((await due()).length, 12, 'never checked: due straight away');
    assert.deepEqual(await due(), [], 'once a minute at most');
    const [ana, ...idle] = ids;
    await api.rpc('lastfm_set', { p_id: ana, p_key: 'a|b', p_track: track('itunes:1') });

    const counts = Object.fromEntries(ids.map((id) => [id, 0]));
    let busiest = 0;
    for (let i = 0; i < 20; i++) {
      await api.clock.advance(MIN);
      const now = await due();
      for (const id of now) counts[id]++;
      busiest = Math.max(busiest, now.filter((id) => id !== ana).length);
    }
    assert.equal(counts[ana], 20, 'listening: every minute');
    assert.deepEqual(idle.map((id) => counts[id]), idle.map(() => 2), 'not listening: every ten');
    assert.ok(busiest < idle.length, 'not all in the same minute');

    await api.rpc('lastfm_set', { p_id: ana, p_key: null, p_track: null });
    await api.clock.advance(MIN);
    assert.ok((await due()).includes(ana), 'just stopped: still watched closely');
    await api.clock.advance(31 * MIN);
    await due();
    let after = 0;
    for (let i = 0; i < 10; i++) {
      await api.clock.advance(MIN);
      if ((await due()).includes(ana)) after++;
    }
    assert.equal(after, 1, 'quiet for half an hour: every ten');
  });

  test('knows who Last.fm never shows a live song for', async () => {
    const api = await freshDb({ seed: false });
    const ana = await api.signUp({ handle: 'ana' });
    await api.rpc('set_area', QW);
    await api.rpc('set_sharing', { p_on: true });
    await api.rpc('set_lastfm', { p_user: 'ana_listens' });
    const finished = async () => {
      await api.clock.advance(11 * MIN);
      return (await api.rpc('lastfm_due', { p_limit: 10 }))[0].finished;
    };
    await api.rpc('lastfm_set', { p_id: ana, p_key: 'a|b', p_track: track('itunes:1'), p_live: false });
    assert.deepEqual(await open(api, ana), ['itunes:1'], 'the finished song is put on');
    assert.equal(await finished(), true, 'and doesn’t count as a live one');
    await api.rpc('lastfm_set', { p_id: ana, p_key: 'c|d', p_track: track('itunes:2') });
    assert.equal(await finished(), false);
    await api.rpc('lastfm_set', { p_id: ana, p_key: null, p_track: null });
    await api.clock.advance(13 * 24 * 60 * MIN);
    assert.equal(await finished(), false, 'still remembered after 13 days');
    await api.clock.advance(24 * 60 * MIN);
    assert.equal(await finished(), true, 'not after 14');
    await api.rpc('lastfm_set', { p_id: ana, p_key: 'e|f', p_track: track('itunes:3') });
    await api.rpc('set_lastfm', { p_user: 'ana_new' });
    assert.equal(await finished(), true, 'another account starts over');
  });

  test('a song on repeat is a play each time, and only for the song Last.fm put on', async () => {
    const api = await freshDb({ seed: false });
    const ana = await api.signUp({ handle: 'ana' });
    await api.rpc('set_area', QW);
    await api.rpc('set_sharing', { p_on: true });
    await api.rpc('set_lastfm', { p_user: 'ana_listens' });
    const since = async () => Number((await api.db.query('select lastfm_loop_at as t from app.profiles where id = $1', [ana])).rows[0].t);
    const again = (starts, key = 'a|b', user = 'ana_listens') => api.rpc('lastfm_again', { p_id: ana, p_key: key, p_user: user, p_starts: starts });
    await api.rpc('lastfm_set', { p_id: ana, p_key: 'a|b', p_track: track('itunes:1') });
    const t0 = await since();
    await again([t0 - 20_000]); // the first play, sent once it finished
    assert.equal(await plays(api, ana), 1);

    await api.clock.advance(8 * MIN);
    const [two, three] = [t0 + 3 * MIN, t0 + 6 * MIN];
    await again([three, two + 4_000, two]); // newest first, one of them sent by two apps
    assert.equal(await plays(api, ana), 3);
    assert.deepEqual(await open(api, ana), ['itunes:1'], 'still one song on');
    await again([three, two]);
    assert.equal(await plays(api, ana), 3, 'never counted twice');
    await again([t0 + 7 * MIN], 'c|d');
    await again([t0 + 7 * MIN], 'a|b', 'someone_else');
    await again([t0 + 60 * MIN]); // a clock that's wrong
    assert.equal(await plays(api, ana), 3);

    await api.rpc('set_now_playing', { p_track: track('itunes:2'), p_note: null });
    await again([t0 + 7 * MIN]);
    assert.deepEqual(await open(api, ana), ['itunes:2'], 'a song picked by hand stays');
    assert.equal(await plays(api, ana), 4);

    // a finished song starts counting from when it started, so the next time round isn't missed
    await api.rpc('lastfm_set', { p_id: ana, p_key: 'e|f', p_track: track('itunes:3'), p_live: false, p_started: t0 + 4 * MIN });
    await again([t0 + 7 * MIN, t0 + 4 * MIN], 'e|f');
    assert.equal(await plays(api, ana), 6);
    // one that couldn't be put on doesn't count as the song before it
    await api.rpc('lastfm_set', { p_id: ana, p_key: 'x|y', p_track: null });
    await again([t0 + 8 * MIN], 'x|y');
    assert.equal(await plays(api, ana), 6);
  });

  test('puts songs on and takes them off, without doubling up with the phone or touching a hand-picked song', async () => {
    const api = await freshDb({ seed: false });
    const ana = await api.signUp({ handle: 'ana' });
    await api.rpc('set_area', QW);
    await api.rpc('set_sharing', { p_on: true });
    await api.rpc('set_lastfm', { p_user: 'ana_listens' });
    const a = track('itunes:1', 'Racing Mount Pleasant', 'Regulate');

    await api.rpc('lastfm_set', { p_id: ana, p_key: 'racing mount pleasant|regulate', p_track: a });
    assert.deepEqual(await open(api, ana), ['itunes:1']);
    await api.rpc('set_now_playing', { p_track: a, p_note: null }); // the phone, open, saw the same song
    assert.equal(await plays(api, ana), 1, 'still one play');
    // the next person playing it gets the same Apple song without a search; Last.fm's own copies aren't remembered
    assert.equal((await api.rpc('lastfm_known', { p_key: 'racing mount pleasant|regulate' })).id, 'itunes:1');
    assert.equal(await api.rpc('lastfm_known', { p_key: 'nobody|played' }), null);

    await api.clock.advance(4 * MIN);
    await api.rpc('lastfm_set', { p_id: ana, p_key: null, p_track: null });
    assert.deepEqual(await open(api, ana), [], 'Last.fm went quiet, so the song came off');

    const mine = track('itunes:2');
    await api.rpc('set_now_playing', { p_track: mine, p_note: null });
    await api.rpc('lastfm_set', { p_id: ana, p_key: null, p_track: null });
    assert.deepEqual(await open(api, ana), ['itunes:2'], 'a song picked by hand stays');

    // a cover from nowhere earshot trusts: nothing goes on, nothing breaks, and that song isn't tried again
    await api.rpc('lastfm_set', { p_id: ana, p_key: 'x|y', p_track: { ...track('lastfm:x'), artworkUrl: 'https://evil.example/a.jpg' } });
    assert.deepEqual(await open(api, ana), ['itunes:2']);
    assert.equal((await api.rpc('lastfm_due', { p_limit: 10 }))[0].key, 'x|y');
    assert.equal(await api.rpc('lastfm_known', { p_key: 'x|y' }), null);

    // an answer about a name they've since switched from is dropped: song, silence and top artists alike
    await api.rpc('set_lastfm', { p_user: 'ana_new' });
    await api.rpc('lastfm_set', { p_id: ana, p_key: 'old|song', p_track: track('itunes:3'), p_user: 'ana_listens' });
    await api.rpc('lastfm_set_top', { p_id: ana, p_artists: ['Old Taste'], p_user: 'ana_listens' });
    assert.deepEqual(await open(api, ana), ['itunes:2']);
    assert.equal((await api.db.query('select lastfm_top from app.profiles where id = $1', [ana])).rows[0].lastfm_top, null);
    await api.rpc('lastfm_set', { p_id: ana, p_key: 'new|song', p_track: track('itunes:4'), p_user: 'ana_new' });
    await api.rpc('lastfm_set_top', { p_id: ana, p_artists: ['New Taste'], p_user: 'ana_new' });
    assert.deepEqual(await open(api, ana), ['itunes:4']);
    await api.rpc('lastfm_set', { p_id: ana, p_key: null, p_track: null, p_user: 'ana_listens' });
    assert.deepEqual(await open(api, ana), ['itunes:4']);
    assert.deepEqual((await api.db.query('select lastfm_top from app.profiles where id = $1', [ana])).rows[0].lastfm_top, ['New Taste']);
    await api.rpc('set_lastfm', { p_user: 'ana_listens' });

    // unlinking stops it, and the person's other phones can see that
    assert.equal(await api.rpc('get_lastfm'), 'ana_listens');
    await api.rpc('set_lastfm', { p_user: null });
    assert.equal(await api.rpc('get_lastfm'), null);
    await api.as(null);
    assert.ok(await api.fails('get_lastfm'), 'logged out is an error, not "unlinked"');
    await api.as(ana);
    assert.deepEqual(await api.rpc('lastfm_due', { p_limit: 10 }), []);
  });
});

describe('busier areas, for an empty Nearby', () => {
  test('counts only, at least two people, never your own area', async () => {
    const api = await freshDb({ seed: false });
    const onAir = async (handle, area, homeCity = 'Toronto') => {
      const id = await api.signUp({ handle, homeCity });
      await api.rpc('set_area', { p_area: area, p_source: 'gps' });
      await api.rpc('set_sharing', { p_on: true });
      await api.rpc('set_now_playing', { p_track: track(`t-${handle}`), p_note: null });
      return id;
    };
    await onAir('k1', 'to-kensington');
    await onAir('k2', 'to-kensington');
    await onAir('k3', 'to-kensington');
    await onAir('d1', 'to-downtown');
    await onAir('d2', 'to-downtown');
    await onAir('lonely', 'to-junction');

    const me = await onAir('me', 'to-downtown');
    assert.deepEqual(await api.rpc('get_busy_areas'), [{ areaId: 'to-kensington', onAir: 3 }], 'not my own area, and not the Junction with one person');
    const text = JSON.stringify(await api.rpc('get_busy_areas'));
    assert.ok(!text.includes('k1'), 'never who');

    // only your own patch: Texas doesn't see Kensington, Toronto doesn't see Austin
    await onAir('a1', 'nb:US|TX|Austin|Zilker', 'Austin, Texas');
    await onAir('a2', 'nb:US|TX|Austin|Zilker', 'Austin, Texas');
    await api.signUp({ handle: 'tex', homeCity: 'Dallas, Texas' });
    assert.deepEqual(await api.rpc('get_busy_areas'), [{ areaId: 'nb:US|TX|Austin|Zilker', onAir: 2 }], 'anywhere in Texas');
    await api.as(me);
    assert.deepEqual(await api.rpc('get_busy_areas'), [{ areaId: 'to-kensington', onAir: 3 }], 'Toronto still only sees the GTA');
  });
});

describe('the neighbourhood chart', () => {
  test('ranks songs by people, not plays; no names; your early plays get a private stamp; only this area and this week', async () => {
    const api = await freshDb({ seed: false });
    const DAY = 24 * 60 * MIN;
    const people = {};
    for (const h of ['anna', 'ben', 'cleo', 'dev']) {
      people[h] = await api.signUp({ handle: h });
      await api.rpc('set_area', { p_area: h === 'dev' ? 'to-downtown' : 'to-kensington', p_source: 'gps' });
      await api.rpc('set_sharing', { p_on: true });
    }
    const play = async (h, id) => {
      await api.as(people[h]);
      await api.rpc('set_now_playing', { p_track: track(id), p_note: null });
    };

    await play('anna', 'pink-moon'); // anna is first
    await api.clock.advance(5 * DAY);
    await play('ben', 'pink-moon');
    await play('cleo', 'pink-moon');
    for (let i = 0; i < 4; i++) {
      await play('anna', 'repeat'); // one person on repeat
      await play('anna', 'gap');
    }
    await play('dev', 'elsewhere'); // another area

    await api.as(people.anna);
    const chart = await api.rpc('get_area_chart');
    assert.deepEqual(chart[0], { track: chart[0].track, people: 3, earlyDays: 5 });
    assert.equal(chart[0].track.id, 'pink-moon');
    assert.equal(chart.find((c) => c.track.id === 'repeat').people, 1, 'repeats count once');
    assert.ok(!chart.some((c) => c.track.id === 'elsewhere'), 'only this area');
    assert.ok(!JSON.stringify(chart).includes(people.ben), 'no names');

    await api.as(people.ben);
    assert.equal((await api.rpc('get_area_chart'))[0].earlyDays, null, 'ben was not first');

    await api.clock.advance(8 * DAY);
    await api.as(people.anna);
    assert.deepEqual(await api.rpc('get_area_chart'), [], 'a week later the chart starts fresh');
  });
});

describe('one song with several ids', () => {
  test('is one line on the chart and on the map; a live version or another song is not', async () => {
    const api = await freshDb({ seed: false });
    const play = async (id, title, artist = 'The Strokes') => api.rpc('set_now_playing', { p_track: { ...track(id), title, artist }, p_note: null });
    const join = async (handle) => {
      const who = await api.signUp({ handle });
      await api.rpc('set_area', { p_area: 'to-kensington', p_source: 'gps' });
      await api.rpc('set_sharing', { p_on: true });
      return who;
    };
    const fay = await join('fay');
    await play('lastfm:the-strokes|you-only-live-once', 'You Only Live Once');
    await api.clock.advance(2 * 24 * 60 * MIN);
    await join('gus');
    await play('album-copy', 'You Only Live Once (feat. Nobody)');
    await api.clock.advance(MIN);
    await play('single-copy', 'You only live once!');
    await api.clock.advance(MIN);
    await play('live', 'You Only Live Once (Live)');
    await api.clock.advance(MIN);
    await play('q', '?', 'XXXTENTACION');
    await api.clock.advance(MIN);
    await play('bang', '!', 'XXXTENTACION');

    await api.as(fay);
    const chart = await api.rpc('get_area_chart');
    assert.deepEqual(chart.map((c) => [c.track.id, c.people]), [['single-copy', 2], ['bang', 1], ['q', 1], ['live', 1]]);
    assert.equal(chart[0].earlyDays, 2, 'first, whichever copy it was');
    const [area] = await api.rpc('get_city_map');
    assert.deepEqual([area.top.track.id, area.top.people], ['single-copy', 2]);
  });
});

describe('the city map', () => {
  test('counts and songs per area, quiet below two, no names; any area’s chart can be opened', async () => {
    const api = await freshDb({ seed: false });
    const at = {};
    const onAir = async (handle, area, id) => {
      at[handle] = await api.signUp({ handle });
      await api.rpc('set_area', { p_area: area, p_source: 'gps' });
      await api.rpc('set_sharing', { p_on: true });
      await api.rpc('set_now_playing', { p_track: track(id), p_note: null });
    };
    await onAir('k1', 'to-kensington', 'pink-moon');
    await onAir('k2', 'to-kensington', 'pink-moon');
    await onAir('k3', 'to-kensington', 'other');
    await onAir('lonely', 'to-junction', 'secret-song');

    const map = await api.rpc('get_city_map');
    assert.equal(map.length, 1, 'the Junction has one person: quiet, and their song stays off the map');
    assert.equal(map[0].areaId, 'to-kensington');
    assert.equal(map[0].onAir, 3);
    assert.equal(map[0].top.track.id, 'pink-moon');
    assert.equal(map[0].top.people, 2);
    assert.ok(!JSON.stringify(map).includes(at.k1), 'no names');

    const chart = await api.rpc('get_area_chart', { p_area: 'to-kensington' });
    assert.equal(chart[0].track.id, 'pink-moon', 'the lonely Junction user can read Kensington’s chart');
    assert.equal((await api.rpc('get_area_chart'))[0].track.id, 'secret-song', 'and still gets their own by default');
  });
});

const lifted = (s) => Math.min(99, Math.round(100 * (s + 0.6 * s * (1 - s)))); // app.match_percent
describe('taste match', () => {
  const wall = async (api, me, tracks) => {
    const room = (await api.rpc('get_room', { p_person: me })).room;
    await api.rpc('save_room', {
      p_room: { ...room, sections: [{ kind: 'wall', title: 'the wall', trackIds: tracks.map((t) => t.id) }, ...room.sections] },
      p_tracks: tracks,
    });
  };

  test('from what people show in earshot: shared artists, a same song, and an honest "thin"', async () => {
    const api = await freshDb({ seed: false });
    const anna = await api.signUp({ handle: 'anna' });
    await wall(api, anna, [track('a1', 'Big Thief', 'Not'), track('a2', 'Alvvays'), track('a3', 'Mitski'), track('a4', 'Sade')]);
    const ben = await api.signUp({ handle: 'ben' });
    await wall(api, ben, [track('a1', 'Big Thief', 'Not'), track('b2', 'alvvays'), track('b3', 'Drake'), track('b4', 'SZA')]);

    const m = await api.rpc('get_taste_match', { p_person: anna });
    assert.equal(m.basis, 'earshot');
    assert.equal(m.confidence, 'thin');
    assert.equal(m.score, lifted(Math.sqrt(2 / 4)), 'Big Thief and Alvvays, any case');
    assert.deepEqual(m.shared.map((s) => s.toLowerCase()).sort(), ['alvvays', 'big thief']);
    assert.equal(m.sameSong, 'Not');
    assert.equal(await api.rpc('get_taste_match', { p_person: ben }), null, 'not with yourself');
  });

  test('with Last.fm on both sides it uses a year of listening; too little is "none"; blocks hide it; off air never counts', async () => {
    const api = await freshDb({ seed: false });
    const anna = await api.signUp({ handle: 'anna' });
    await api.rpc('set_lastfm', { p_user: 'anna_fm' });
    const ben = await api.signUp({ handle: 'ben' });
    await api.rpc('set_lastfm', { p_user: 'ben_fm' });
    const top = (names) => names.concat(Array.from({ length: 20 }, (_, i) => `filler ${names[0]} ${i}`));
    await api.rpc('lastfm_set_top', { p_id: anna, p_artists: top(['Big Thief', 'Mitski', 'Sade']) });
    await api.rpc('lastfm_set_top', { p_id: ben, p_artists: top(['Mitski', 'Drake', 'Big Thief']) });
    const m = await api.rpc('get_taste_match', { p_person: anna });
    assert.equal(m.basis, 'lastfm');
    assert.equal(m.confidence, 'solid');
    assert.deepEqual(m.shared, ['Big Thief', 'Mitski'], 'in their order, most-played first');
    assert.equal(m.score, lifted(Math.sqrt(2 / 23)));

    const cleo = await api.signUp({ handle: 'cleo' });
    await api.rpc('set_now_playing', { p_track: track('c1', 'Big Thief'), p_note: null }); // off air: never counts
    await api.as(ben);
    assert.deepEqual(
      (({ score, confidence }) => ({ score, confidence }))(await api.rpc('get_taste_match', { p_person: cleo })),
      { score: null, confidence: 'none' },
    );
    await api.rpc('block_person', { p_person: anna });
    assert.equal(await api.rpc('get_taste_match', { p_person: anna }), null);
  });
});

describe('taste match, past year and all-time', () => {
  test('70% the past year, 30% all-time, and long-time favourites get their own mention', async () => {
    const api = await freshDb({ seed: false });
    const fill = (tag, n) => Array.from({ length: n }, (_, i) => `${tag} ${i}`);
    const anna = await api.signUp({ handle: 'anna' });
    await api.rpc('set_lastfm', { p_user: 'anna_fm' });
    const ben = await api.signUp({ handle: 'ben' });
    await api.rpc('set_lastfm', { p_user: 'ben_fm' });
    // this year: 5 of 25 shared. all time: 10 of 40 shared, including Radiohead, which isn't shared this year
    const year = ['Big Thief', 'Mitski', 'Sade', 'SZA', 'Alvvays'];
    const ever = ['Radiohead', 'Big Thief', ...fill('old', 8)];
    await api.rpc('lastfm_set_top', { p_id: anna, p_artists: [...year, ...fill('a', 20)], p_all: [...ever, ...fill('aa', 30)] });
    await api.rpc('lastfm_set_top', { p_id: ben, p_artists: [...year, ...fill('b', 20)], p_all: [...ever, ...fill('bb', 30)] });

    const m = await api.rpc('get_taste_match', { p_person: anna });
    const expected = lifted(0.7 * Math.sqrt(5 / 25) + 0.3 * Math.sqrt(10 / 40));
    assert.equal(m.score, expected);
    assert.equal(m.basis, 'lastfm');
    assert.deepEqual(m.shared, ['Big Thief', 'Mitski', 'Sade']);
    assert.deepEqual(m.roots, ['Radiohead', 'old 0'], 'all-time favourites not already in this year’s list, theirs first');

    await api.rpc('lastfm_set_top', { p_id: anna, p_artists: [...year, ...fill('a', 20)], p_all: null });
    assert.equal((await api.rpc('get_taste_match', { p_person: anna })).score, lifted(Math.sqrt(5 / 25)), 'no all-time list: the past year alone');
  });
});
