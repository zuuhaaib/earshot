// Home cities beyond the GTA: "City, Region" homes, state and province boards, the GTA left as it was.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, START, track } from './harness.mjs';

describe('home cities anywhere in Canada and the US', () => {
  test('pick any city in a known region; boards by city, by state, and the GTA', async () => {
    const api = await freshDb({ seed: false });
    await api.signUp({ handle: 'austin1', homeCity: 'Austin, Texas' });
    await api.rpc('post_to_city', { p_track: track('t1'), p_note: 'from austin' });
    await api.signUp({ handle: 'dallas1', homeCity: 'Dallas, Texas' });
    await api.rpc('post_to_city', { p_track: track('t2'), p_note: 'from dallas' });
    await api.signUp({ handle: 'pdxor', homeCity: 'Portland, Oregon' });
    await api.rpc('post_to_city', { p_track: track('t3'), p_note: 'from oregon' });
    await api.signUp({ handle: 'pdxme', homeCity: 'Portland, Maine' });
    await api.rpc('post_to_city', { p_track: track('t4'), p_note: 'from maine' });
    await api.signUp({ handle: 'tdot', homeCity: 'Toronto' });
    await api.rpc('post_to_city', { p_track: track('t5'), p_note: 'from toronto' });

    const notes = async (scope) => (await api.rpc('get_city_feed', { p_scope: scope })).posts.map((p) => p.note).sort();
    assert.deepEqual(await notes('Austin, Texas'), ['from austin']);
    assert.deepEqual(await notes('Texas'), ['from austin', 'from dallas']);
    assert.deepEqual(await notes('Portland, Maine'), ['from maine'], 'two Portlands, two boards');
    assert.deepEqual(await notes('Ontario'), ['from toronto'], 'the GTA is in Ontario');
    assert.deepEqual(await notes('GTA'), ['from toronto']);

    // moving home: anywhere real, nowhere made up
    await api.rpc('set_home_city', { p_city: 'Ottawa, Ontario' });
    assert.equal((await api.rpc('get_session')).me.homeCity, 'Ottawa, Ontario');
    for (const bad of ['Ottawa', 'Atlantis, Narnia', 'a, b, Texas', 'x'.repeat(80) + ', Texas', ''])
      assert.equal(await api.fails('set_home_city', { p_city: bad }), 'unknown-city', bad);

    // another country: once every 30 days; moving within one is free
    await api.rpc('set_home_city', { p_city: 'Austin, Texas' });
    assert.equal(await api.fails('set_home_city', { p_city: 'Toronto' }), 'country-too-soon');
    await api.rpc('set_home_city', { p_city: 'Dallas, Texas' });
    await api.clock.set(START + 31 * 86400000);
    await api.rpc('set_home_city', { p_city: 'Toronto' });

    // sign-up with a made-up home falls back to Toronto
    await api.signUp({ handle: 'nowhere1', homeCity: 'Gotham, Nowhere' });
    assert.equal((await api.rpc('get_session')).me.homeCity, 'Toronto');
  });

  test('an artist room counts threads in the wider board around a city', async () => {
    const api = await freshDb({ seed: false });
    await api.signUp({ handle: 'dallas2', homeCity: 'Dallas, Texas' });
    await api.rpc('start_thread', { p_artist: 'Geese', p_title: 'dallas show', p_body: '' });
    await api.signUp({ handle: 'denver2', homeCity: 'Denver, Colorado' });
    await api.rpc('start_thread', { p_artist: 'Geese', p_title: 'denver show', p_body: '' });
    await api.signUp({ handle: 'austin2', homeCity: 'Austin, Texas' });
    const room = await api.rpc('get_artist_space', { p_artist: 'Geese', p_scope: 'Austin, Texas' });
    assert.equal(room.threads.length, 0);
    assert.equal(room.elsewhere, 1, 'Dallas counts, Denver doesn’t');
    assert.deepEqual((await api.rpc('get_artist_space', { p_artist: 'Geese', p_scope: 'Texas' })).threads.map((t) => t.title), ['dallas show']);
  });

  test('areas the phone named: their name, and their own time zone for "this evening"', async () => {
    const api = await freshDb({ seed: false });
    const one = async (sql, args) => Object.values((await api.db.query(sql, args)).rows[0])[0];
    assert.equal(await one(`select app.area_name('nb:US|NY|Brooklyn|Williamsburg')`), 'Williamsburg');
    assert.equal(await one(`select app.area_name('nb:US|TX|Marfa|')`), 'Marfa');
    assert.equal(await one(`select app.area_name('to-annex')`), 'The Annex');
    assert.equal(await one(`select app.area_zone('nb:US|CA|Los Angeles|Silver Lake')`), 'America/Los_Angeles');
    assert.equal(await one(`select app.area_zone('to-annex')`), 'America/Toronto');
    // 9 pm in LA is midnight in Toronto: still the evening there
    const at = Date.UTC(2026, 11, 6, 5, 0); // 05:00 UTC = 21:00 in LA
    assert.equal(await one(`select app.when_words($1, $2, 'America/Los_Angeles')`, [at, at + 2 * 3600_000]), 'this evening');
  });

  test('spots to visit in a city: the neighbourhoods people there have been on air in, busiest first', async () => {
    const api = await freshDb({ seed: false });
    const play = async (handle, area) => {
      await api.signUp({ handle, homeCity: 'Austin, Texas' });
      await api.rpc('set_area', { p_area: area, p_source: 'gps' });
      await api.rpc('set_sharing', { p_on: true });
      await api.rpc('set_now_playing', { p_track: track(handle), p_note: null });
    };
    await play('a1', 'nb:US|TX|Austin|Hyde Park');
    await play('a2', 'nb:US|TX|Austin|Hyde Park');
    await play('a3', 'nb:US|TX|Austin|Zilker');
    await play('d1', 'nb:US|TX|Dallas|Deep Ellum');
    assert.deepEqual(await api.rpc('get_spots', { p_prefix: 'nb:US|TX|Austin|' }), ['nb:US|TX|Austin|Hyde Park', 'nb:US|TX|Austin|Zilker']);
    assert.deepEqual(await api.rpc('get_spots', { p_prefix: 'nb:US|TX|Aus' }), [], 'whole city names only');
    assert.deepEqual(await api.rpc('get_spots', { p_prefix: 'nb:US|TX|%|' }), [], 'no wildcards');
    await api.clock.set(START + 31 * 86400000);
    assert.deepEqual(await api.rpc('get_spots', { p_prefix: 'nb:US|TX|Austin|' }), [], 'only lately');
  });
});

