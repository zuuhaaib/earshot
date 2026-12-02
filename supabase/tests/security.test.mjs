// Fixes from the security review: planted song links, off-air listening in
// rooms, and hopping between areas to find someone.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, MIN, track } from './harness.mjs';

const QW = { p_area: 'to-queen-west', p_source: 'gps' };

describe('song links come only from the services earshot uses', () => {
  test('artwork or audio from anywhere else is refused, so a real song cannot be planted for everyone', async () => {
    const api = await freshDb({ seed: false });
    const someone = await api.signUp({ handle: 'someone' });
    const real = track('itunes:1693813373', 'Big Thief', 'Vampire Empire');
    const planted = [
      { ...real, artworkUrl: 'https://evil.example/cover.jpg' },
      { ...real, artworkUrl: 'http://is1-ssl.mzstatic.com/x.jpg' }, // not https
      { ...real, artworkUrl: 'https://evil.example/.mzstatic.com/x.jpg' },
      { ...real, artworkUrl: 'https://user@evil.example/is1-ssl.mzstatic.com/x.jpg' },
      { ...real, previewUrl: 'https://evil.example/listen.m4a' },
      { ...real, previewUrl: 'https://itunes.apple.com.evil.example/a.m4a' },
    ];
    for (const t of planted) {
      assert.equal(await api.fails('post_to_city', { p_track: t, p_note: 'listen' }), 'bad-track', JSON.stringify(t));
      assert.equal(await api.fails('set_now_playing', { p_track: t, p_note: null }), 'bad-track');
    }
    assert.equal((await api.db.query("select count(*)::int as n from app.tracks where id = 'itunes:1693813373'")).rows[0].n, 0, 'nothing was stored');

    // the real thing still goes through, and so do Last.fm and Spotify covers with no preview
    await api.rpc('set_now_playing', { p_track: real, p_note: null });
    for (const cover of ['https://lastfm.freetls.fastly.net/i/u/300x300/abc.jpg', 'https://lastfm-img.freetls.fastly.net/i/u/300x300/abcd.jpg', 'https://i.scdn.co/image/abc']) {
      await api.rpc('set_now_playing', { p_track: { ...track(`other-${cover.length}`), artworkUrl: cover, previewUrl: null }, p_note: null });
    }
    assert.equal(someone.length > 0, true);
  });
});

describe('rooms only show what you played on air', () => {
  test('off-air listening stays out of your room, and going off air later keeps what was public', async () => {
    const api = await freshDb({ seed: false });
    const me = await api.signUp({ handle: 'me' });
    await api.rpc('set_area', QW);
    await api.rpc('set_now_playing', { p_track: track('private-1'), p_note: null }); // off air
    await api.rpc('set_sharing', { p_on: true });
    await api.rpc('set_now_playing', { p_track: track('public-1'), p_note: null });
    await api.rpc('set_sharing', { p_on: false });
    await api.rpc('set_now_playing', { p_track: track('private-2'), p_note: null });

    await api.signUp({ handle: 'visitor' });
    const room = await api.rpc('get_room', { p_person: me });
    assert.deepEqual(room.room.sections.find((s) => s.kind === 'recent').trackIds, ['public-1']);
  });
});

describe('changing area', () => {
  test('visiting a picked spot: not more than once every five minutes or twelve times a day', async () => {
    const api = await freshDb({ seed: false });
    await api.signUp({ handle: 'visitor' });
    const pick = (area) => api.fails('set_area', { p_area: area, p_source: 'picked' });
    await pick('to-queen-west'); // the first placing isn't a move
    assert.equal(await pick('to-queen-west'), null, 'nor is staying put');
    assert.equal(await pick('to-annex'), null);
    assert.equal(await pick('to-danforth'), 'moving-too-fast');

    const areas = ['to-downtown', 'to-kensington', 'to-yorkville', 'to-little-italy', 'to-liberty', 'to-parkdale', 'to-roncy', 'to-junction', 'to-st-clair', 'to-leslieville', 'to-danforth', 'to-beaches'];
    let moved = 1;
    for (const area of areas) {
      await api.clock.advance(6 * MIN);
      if ((await pick(area)) === null) moved++;
    }
    assert.equal(moved, 12, 'twelve visits in a day');
    await api.clock.advance(24 * 60 * MIN);
    assert.equal(await pick('to-annex'), null, 'a new day');
  });

  test('your location moves more freely: once a minute, a hundred a day, and it does not use up visits', async () => {
    const api = await freshDb({ seed: false });
    await api.signUp({ handle: 'commuter' });
    const go = (area) => api.fails('set_area', { p_area: area, p_source: 'gps' });
    await go('to-parkdale');
    assert.equal(await go('to-queen-west'), null);
    assert.equal(await go('to-kensington'), 'moving-too-fast', 'not twice in one minute');
    await api.clock.advance(MIN + 1);
    assert.equal(await go('to-kensington'), null, 'a streetcar ride along Queen is fine');
    assert.equal(await api.fails('set_area', { p_area: 'to-annex', p_source: 'picked' }), null, 'visits have their own allowance');

    for (let i = 0; i < 110; i++) {
      await api.clock.advance(MIN + 1);
      await go(i % 2 ? 'to-downtown' : 'to-liberty');
    }
    const moves = await api.db.query("select count(*)::int as n from app.area_moves where source = 'gps'");
    assert.equal(moves.rows[0].n, 100, 'a hundred location moves in a day');
    const here = (await api.rpc('get_session')).areaId;
    await api.clock.advance(MIN + 1);
    assert.equal(await go(here === 'to-liberty' ? 'to-downtown' : 'to-liberty'), 'moving-too-fast', 'the hundred-and-first is refused');
  });
});

describe('room links', () => {
  test('a handle only finds a room once its owner turns links on, never through a block, and only for signed-in people', async () => {
    const api = await freshDb({ seed: false });
    const anna = await api.signUp({ handle: 'anna.lee' });
    const ben = await api.signUp({ handle: 'ben' });
    assert.equal(await api.rpc('find_by_handle', { p_handle: 'anna.lee' }), null, 'off by default');

    await api.as(anna);
    await api.rpc('set_findable', { p_on: true });
    assert.equal((await api.rpc('get_session')).findable, true);
    await api.as(ben);
    assert.equal(await api.rpc('find_by_handle', { p_handle: 'Anna.Lee ' }), anna, 'any case, stray spaces');
    assert.equal(await api.rpc('find_by_handle', { p_handle: 'nobody' }), null);

    await api.rpc('block_person', { p_person: anna });
    assert.equal(await api.rpc('find_by_handle', { p_handle: 'anna.lee' }), null, 'blocked');
    await api.rpc('unblock_person', { p_person: anna });

    await api.as(anna);
    await api.rpc('set_findable', { p_on: false });
    await api.as(ben);
    assert.equal(await api.rpc('find_by_handle', { p_handle: 'anna.lee' }), null, 'turned off again');

    await api.as(null);
    assert.equal(await api.fails('find_by_handle', { p_handle: 'anna.lee' }), 'not-signed-in');
  });
});

describe('on air means really there', () => {
  test('a picked spot is for looking around: no going on air from it, and picking one takes you off air', async () => {
    const api = await freshDb({ seed: false });
    const me = await api.signUp({ handle: 'visitor' });
    await api.rpc('set_area', { p_area: 'to-kensington', p_source: 'picked' });
    assert.equal(await api.fails('set_sharing', { p_on: true }), 'needs-location');

    await api.clock.advance(10 * MIN);
    await api.rpc('set_area', { p_area: 'to-downtown', p_source: 'gps' });
    await api.rpc('set_sharing', { p_on: true });
    await api.rpc('set_now_playing', { p_track: track('t1'), p_note: null });

    await api.clock.advance(10 * MIN);
    await api.rpc('set_area', { p_area: 'to-kensington', p_source: 'picked' });
    const session = await api.rpc('get_session');
    assert.equal(session.sharing, false, 'off air once you only picked the spot');
    const where = await api.db.query('select area_id from app.plays where user_id = $1', [me]);
    assert.deepEqual(where.rows.map((r) => r.area_id), [null], 'and the song left Nearby');
  });
});
