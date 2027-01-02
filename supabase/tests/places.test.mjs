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
    // the whole-country boards: everyone in it, nobody outside it
    assert.deepEqual(await notes('United States'), ['from austin', 'from dallas', 'from maine', 'from oregon']);
    assert.deepEqual(await notes('Canada'), ['from toronto']);
    await api.rpc('start_thread', { p_artist: 'Geese', p_title: 'texas show', p_body: '' });
    assert.deepEqual((await api.rpc('get_artist_space', { p_artist: 'Geese', p_scope: 'United States' })).threads.map((t) => t.title), []);
    assert.equal((await api.rpc('get_artist_space', { p_artist: 'Geese', p_scope: 'Canada' })).threads.length, 1, 'toronto’s thread');
    // the world's board: every city
    assert.deepEqual(await notes('World'), ['from austin', 'from dallas', 'from maine', 'from oregon', 'from toronto']);
    const world = await api.rpc('get_artist_space', { p_artist: 'Geese', p_scope: 'World' });
    assert.deepEqual([world.threads.length, world.elsewhere], [1, 0]);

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

  test('the rest of the world: homes in local spellings, countries, time zones, moving between them', async () => {
    const api = await freshDb({ seed: false });
    for (const home of ['Manchester, England', 'Dublin, Dublin', "Napier, Hawke's Bay", 'Singapore, Singapore', 'Dubai, Dubai',
      'München, Bayern', "Nice, Provence-Alpes-Côte d'Azur", 'València, Comunidad Valenciana', 'Porto, Porto', 'Wien, Wien', 'Bengaluru, Karnataka', 'Ålesund, Møre og Romsdal']) {
      await api.signUp({ homeCity: home });
      assert.equal((await api.rpc('get_session')).me.homeCity, home, home);
    }
    await api.rpc('post_to_city', { p_track: track('t1'), p_note: 'from ålesund' });
    assert.deepEqual((await api.rpc('get_city_feed', { p_scope: 'Møre og Romsdal' })).posts.map((p) => p.note), ['from ålesund']);

    const one = async (sql) => Object.values((await api.db.query(sql)).rows[0])[0];
    assert.deepEqual(
      await one(`select array[app.city_country('Toronto'), app.city_country('Austin, Texas'), app.city_country('Leeds, England'),
        app.city_country('Cork, Cork'), app.city_country('Perth, Western Australia'), app.city_country('Nelson, Nelson'),
        app.city_country('Singapore, Singapore'), app.city_country('Al Ain, Abu Dhabi'), app.city_country('Köln, Nordrhein-Westfalen'),
        app.city_country('Lyon, Auvergne-Rhône-Alpes'), app.city_country('Bilbao, País Vasco'), app.city_country('Funchal, Madeira'),
        app.city_country('Graz, Steiermark'), app.city_country('Tromsø, Troms'), app.city_country('Kraków, Małopolskie'), app.city_country('Pune, Maharashtra'), app.city_country('Lahore, Punjab (Pakistan)'), app.city_country('Ludhiana, Punjab'),
        app.city_country('Cebu City, Central Visayas'), app.city_country('Amsterdam, Noord-Holland'), app.city_country('Malmö, Skåne'),
        app.city_country('Aarhus, Midtjylland'), app.city_country('Helsinki, Uusimaa'), app.city_country('Ipoh, Perak'), app.city_country('Recife, Pernambuco'), app.city_country('Cali, Valle del Cauca'), app.city_country('Ciudad de México, Ciudad de México'), app.city_country('Santa Fe, New Mexico'), app.city_country('Aosta, Valle d''Aosta'),
        app.city_country('Gent, Vlaanderen'), app.city_country('Genève, Genève'), app.city_country('Brno, Jihomoravský kraj'), app.city_country('Cluj-Napoca, Cluj'), app.city_country('Córdoba, Córdoba (Argentina)'), app.city_country('Montería, Córdoba'), app.city_country('Providencia, Región Metropolitana'), app.city_country('Chachapoyas, Amazonas (Perú)'), app.city_country('Athens, Attica'), app.city_country('Athens, Georgia')]`),
      ['CA', 'US', 'GB', 'IE', 'AU', 'NZ', 'SG', 'AE', 'DE', 'FR', 'ES', 'PT', 'AT', 'NO', 'PL', 'IN', 'PK', 'IN', 'PH', 'NL', 'SE', 'DK', 'FI', 'MY', 'BR', 'CO', 'MX', 'US', 'IT', 'BE', 'CH', 'CZ', 'RO', 'AR', 'CO', 'CL', 'PE', 'GR', 'US'],
    );
    // the same short form, different places: the country decides
    assert.deepEqual(
      await one(`select array[app.area_zone('nb:AU|WA|Perth|Northbridge'), app.area_zone('nb:US|WA|Seattle|Fremont'),
        app.area_zone('nb:ES|CN|Las Palmas de Gran Canaria|Vegueta'), app.area_zone('nb:ES|MD|Madrid|Malasaña'),
        app.area_zone('nb:PT|20|Ponta Delgada|'), app.area_zone('nb:SG|SG|Singapore|Tiong Bahru'), app.area_zone('nb:AE|DU|Dubai|Marina'),
        app.area_zone('nb:NO|03|Oslo|Grünerløkka'), app.area_zone('nb:PL|MZ|Warszawa|Mokotów'), app.area_zone('nb:IE|D|Dublin|Rathmines'), app.area_zone('nb:IN|MH|Mumbai|Bandra'), app.area_zone('nb:PK|SD|Karachi|Clifton'), app.area_zone('nb:PH|00|Makati|Poblacion'), app.area_zone('nb:FI|18|Helsinki|Kallio'), app.area_zone('nb:MY|14|Kuala Lumpur|Bangsar'),
        app.area_zone('nb:BR|SP|São Paulo|Pinheiros'), app.area_zone('nb:BR|AM|Manaus|Centro'), app.area_zone('nb:BR|MS|Campo Grande|Centro'), app.area_zone('nb:BR|PA|Belém|Umarizal'), app.area_zone('nb:CO|DC|Bogotá|Chapinero'),
        app.area_zone('nb:MX|CMX|Ciudad de México|Roma Norte'), app.area_zone('nb:MX|BCN|Tijuana|Zona Centro'), app.area_zone('nb:MX|ROO|Cancún|Centro'), app.area_zone('nb:IT|LOM|Milano|Navigli'),
        app.area_zone('nb:BE|BRU|Brussels|Ixelles'), app.area_zone('nb:CH|ZH|Zürich|Langstrasse'), app.area_zone('nb:CZ|10|Praha|Žižkov'), app.area_zone('nb:RO|B|București|Dorobanți'), app.area_zone('nb:AR|C|Buenos Aires|Palermo'), app.area_zone('nb:CL|RM|Santiago|Lastarria'), app.area_zone('nb:CL|MA|Punta Arenas|Centro'), app.area_zone('nb:PE|LIM|Lima|Barranco'), app.area_zone('nb:GR|I|Athens|Exarcheia')]`),
      ['Australia/Perth', 'America/Los_Angeles', 'Atlantic/Canary', 'Europe/Madrid', 'Atlantic/Azores', 'Asia/Singapore', 'Asia/Dubai', 'Europe/Oslo', 'Europe/Warsaw', 'Europe/Dublin', 'Asia/Kolkata', 'Asia/Karachi', 'Asia/Manila', 'Europe/Helsinki', 'Asia/Kuala_Lumpur', 'America/Sao_Paulo', 'America/Manaus', 'America/Campo_Grande', 'America/Sao_Paulo', 'America/Bogota', 'America/Mexico_City', 'America/Tijuana', 'America/Cancun', 'Europe/Rome', 'Europe/Brussels', 'Europe/Zurich', 'Europe/Prague', 'Europe/Bucharest', 'America/Argentina/Buenos_Aires', 'America/Santiago', 'America/Punta_Arenas', 'America/Lima', 'Europe/Athens'],
    );

    // Perth to Perth is another country, so the 30-day rule applies
    await api.signUp({ handle: 'perth', homeCity: 'Perth, Western Australia' });
    await api.rpc('set_home_city', { p_city: 'Perth, Scotland' });
    assert.equal(await api.fails('set_home_city', { p_city: 'Sydney, New South Wales' }), 'country-too-soon');
    await api.rpc('set_home_city', { p_city: 'Glasgow, Scotland' });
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

  test('finding an artist: thread counts on a board, and suggestions before you type', async () => {
    const api = await freshDb({ seed: false });
    const dal = await api.signUp({ handle: 'dal3', homeCity: 'Dallas, Texas' });
    await api.rpc('start_thread', { p_artist: 'Geese', p_title: 'one', p_body: '' });
    await api.rpc('start_thread', { p_artist: 'geese ', p_title: 'two', p_body: '' });
    await api.rpc('start_thread', { p_artist: 'Wednesday', p_title: 'three', p_body: '' });
    await api.signUp({ handle: 'den3', homeCity: 'Denver, Colorado' });
    await api.rpc('start_thread', { p_artist: 'MJ Lenderman', p_title: 'elsewhere', p_body: '' });
    await api.signUp({ handle: 'aus3', homeCity: 'Austin, Texas' });
    await api.rpc('toggle_save', { p_track: track('s1', 'Fiona Apple') });

    const counts = await api.rpc('find_artists', { p_scope: 'Texas', p_names: ['Geese', 'MJ Lenderman', ' ', 'Fiona Apple'] });
    assert.deepEqual(counts.map((a) => [a.name, a.threads]), [['Geese', 2], ['MJ Lenderman', 0], ['Fiona Apple', 0]], 'in order, blanks dropped');

    const picks = await api.rpc('find_artists', { p_scope: 'Texas', p_names: [] });
    assert.deepEqual(picks.map((a) => [a.name.toLowerCase(), a.threads]), [['geese', 2], ['wednesday', 1], ['fiona apple', 0]], 'the board’s first, then yours');
    assert.ok(picks[2].artworkUrl, 'a picture from a song of theirs');

    await api.rpc('block_person', { p_person: dal });
    assert.deepEqual(await api.rpc('find_artists', { p_scope: 'Texas', p_names: ['Geese'] }), [{ name: 'Geese', threads: 0, artworkUrl: null }], 'not counting people you blocked');
    await api.as(null);
    assert.deepEqual(await api.rpc('find_artists', { p_scope: 'Texas', p_names: [] }), []);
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

  test('nearby: when nobody in your town is on air, the rest of your state, marked as such', async () => {
    const api = await freshDb({ seed: false });
    const onAir = async (handle, area, song = true) => {
      const id = await api.signUp({ handle, homeCity: 'Hartford, Connecticut' });
      await api.rpc('set_area', { p_area: area, p_source: 'gps' });
      await api.rpc('set_sharing', { p_on: true });
      if (song) await api.rpc('set_now_playing', { p_track: track(handle), p_note: null });
      return id;
    };
    const chaplin = await onAir('chaplin1', 'nb:US|CT|Chaplin|');
    await onAir('hampton1', 'nb:US|CT|Hampton|');
    await onAir('mass1', 'nb:US|MA|Amherst|');
    await onAir('storrs1', 'nb:US|CT|Storrs Mansfield|', false);
    const seen = async () => (await api.rpc('get_nearby')).map((x) => [x.person.handle, x.around]).sort();
    assert.deepEqual(await seen(), [['chaplin1', 'US|CT'], ['hampton1', 'US|CT']], 'Connecticut, not Massachusetts');

    // someone on air in your own town: just them, as before
    await onAir('storrs2', 'nb:US|CT|Storrs Mansfield|');
    await api.as((await api.db.query("select id from app.profiles where handle = 'storrs1'")).rows[0].id);
    assert.deepEqual(await seen(), [['storrs2', null]]);

    // a region the phone didn't name: no wider look
    await onAir('noregion', 'nb:US||Nowhere|', false);
    assert.deepEqual(await seen(), []);

    // blocks still hold
    await onAir('willington1', 'nb:US|CT|Willington|', false);
    await api.rpc('block_person', { p_person: chaplin });
    assert.deepEqual(await seen(), [['hampton1', 'US|CT'], ['storrs2', 'US|CT']]);
  });

  test('nearby in the GTA: an empty neighbourhood shows the rest of the GTA, then Ontario, and Ontario includes the GTA', async () => {
    const api = await freshDb({ seed: false });
    const onAir = async (handle, area, song = true) => {
      const id = await api.signUp({ handle });
      await api.rpc('set_area', { p_area: area, p_source: 'gps' });
      await api.rpc('set_sharing', { p_on: true });
      if (song) await api.rpc('set_now_playing', { p_track: track(handle), p_note: null });
      return id;
    };
    const seen = async (id) => {
      await api.as(id);
      return (await api.rpc('get_nearby')).map((x) => [x.person.handle, x.around]).sort();
    };
    const annex = await onAir('annex1', 'to-annex', false);
    await onAir('buffalo1', 'nb:US|NY|Buffalo|');
    await onAir('town1', 'town:hamilton');
    assert.deepEqual(await seen(annex), [], 'never another country');

    const guelph = await onAir('guelph1', 'nb:CA|ON|Guelph|');
    assert.deepEqual(await seen(annex), [['guelph1', 'CA|ON']], 'the whole GTA is quiet: Ontario');

    await onAir('oakville1', 'oa-downtown');
    await onAir('vaughan1', 'va-maple');
    assert.deepEqual(await seen(annex), [['oakville1', 'CA|GTA'], ['vaughan1', 'CA|GTA']]);

    const barrie = await onAir('barrie1', 'nb:CA|ON|Barrie|', false);
    assert.deepEqual(await seen(barrie), [['guelph1', 'CA|ON'], ['oakville1', 'CA|ON'], ['vaughan1', 'CA|ON']]);

    await onAir('annex2', 'to-annex');
    assert.deepEqual(await seen(annex), [['annex2', null]], 'someone in your own neighbourhood: just them, as before');
    assert.deepEqual((await seen(guelph)).map((x) => x[0]), ['annex2', 'oakville1', 'vaughan1']);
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

test('a busy neighbourhood shows its 40 most active people, whoever is playing first', async () => {
  const api = await freshDb({ seed: false });
  const ids = [];
  for (let i = 0; i < 45; i++) {
    await api.clock.advance(60_000);
    ids.push(await api.signUp({ handle: `busy${i}` }));
    await api.rpc('set_area', { p_area: 'to-queen-west', p_source: 'gps' });
    await api.rpc('set_sharing', { p_on: true });
    await api.rpc('set_now_playing', { p_track: track(`b${i}`), p_note: null });
  }
  // the newest listener stops, so they come after everyone still playing
  await api.clock.advance(60_000);
  await api.rpc('set_now_playing', { p_track: null, p_note: null });
  await api.signUp({ handle: 'looking' });
  await api.rpc('set_area', { p_area: 'to-queen-west', p_source: 'gps' });
  const seen = (await api.rpc('get_nearby')).map((x) => x.id);
  assert.deepEqual(seen, ids.slice(4, 44).reverse());
});
