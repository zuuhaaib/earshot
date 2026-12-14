// A song's title, artist and cover come from whichever phone saves it first. These check that a tampered app
// can't name songs for everyone: Last.fm-only songs have to match their own id, and Apple's songs get Apple's
// details once lastfm-sync has looked them up.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, track } from './harness.mjs';
import { fromLookup } from '../functions/lastfm-sync/index.ts';

const row = async (api, id) =>
  (await api.db.query('select title, artist, album, preview_url, check_tries, checked_at from app.tracks where id = $1', [id])).rows[0];

describe('song details', () => {
  test('a new Last.fm-only song has to match its own id', async () => {
    const api = await freshDb({ seed: false });
    await api.signUp({ handle: 'ana' });
    const lastfm = (id, artist, title) => ({ ...track(id, artist, title), artworkUrl: 'https://lastfm.freetls.fastly.net/i/u/300x300/a.png' });

    await api.rpc('toggle_save', { p_track: lastfm('lastfm:the-strokes|barely-legal', 'The Strokes', 'Barely Legal') });
    assert.equal((await row(api, 'lastfm:the-strokes|barely-legal')).title, 'Barely Legal');
    // accents and punctuation squash the same way the app does
    await api.rpc('toggle_save', { p_track: lastfm('lastfm:beyonc-|halo', 'Beyoncé', 'Halo') }); // how older apps wrote it
    await api.rpc('toggle_save', { p_track: lastfm('lastfm:sigur-rós|sæglópur', 'Sigur Rós', 'Sæglópur') });
    await api.rpc('toggle_save', { p_track: lastfm('lastfm:فيروز|نسم-علينا', 'فيروز', 'نسم علينا') });

    assert.equal(await api.fails('toggle_save', { p_track: lastfm('lastfm:radiohead|creep', 'Radiohead', 'something rude') }), 'bad-track');
    assert.equal(await api.fails('toggle_save', { p_track: lastfm('lastfm:radiohead|creep', 'Radiohead', 'Creep but longer') }), 'bad-track', 'not just the start');
    assert.equal(await row(api, 'lastfm:radiohead|creep'), undefined);

    // a cut-short id only has to match as far as it goes
    const long = 'x'.repeat(130);
    await api.rpc('toggle_save', { p_track: lastfm(`lastfm:band|${long}`, 'Band', long) });
  });

  test("Apple's details replace whatever the first phone said, a store at a time", async () => {
    const api = await freshDb({ seed: false });
    await api.signUp({ handle: 'ana' });
    await api.rpc('toggle_save', { p_track: track('itunes:111', 'Radiohead', 'something rude') });
    await api.rpc('toggle_save', { p_track: track('itunes:222', 'Someone', 'Only in Norway') });
    await api.rpc('toggle_save', { p_track: track('itunes:999', 'Nobody', 'Made up') });
    await api.rpc('toggle_save', { p_track: track('t-local', 'Test', 'Not from Apple') });

    const due = await api.rpc('tracks_to_check', { p_limit: 10 });
    assert.deepEqual(due.map((d) => d.id).sort(), ['itunes:111', 'itunes:222', 'itunes:999'], 'only Apple ids');

    await api.rpc('tracks_checked', {
      p_found: [{ id: 'itunes:111', title: 'Creep', artist: 'Radiohead', album: 'Pablo Honey', year: 1993, genre: 'Alternative', artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/c/600x600bb.jpg', previewUrl: null }],
      p_missing: ['itunes:222', 'itunes:999'],
      p_gone: [],
    });
    const creep = await row(api, 'itunes:111');
    assert.equal(creep.title, 'Creep');
    assert.equal(creep.album, 'Pablo Honey');
    assert.equal(creep.preview_url, null, "no clip from Apple, so not the phone's either");
    assert.ok(creep.checked_at);
    assert.equal((await row(api, 'itunes:222')).check_tries, 1, 'tries the next store next time');

    await api.rpc('tracks_checked', { p_found: [], p_missing: ['itunes:999'], p_gone: ['itunes:999'] });
    assert.deepEqual((await api.rpc('tracks_to_check', { p_limit: 10 })).map((d) => d.id), ['itunes:222'], 'checked songs and given-up ones are done');

    // only Apple ids, and only Apple-hosted covers
    await api.rpc('tracks_checked', { p_found: [{ id: 't-local', title: 'Changed', artist: 'X' }, { id: 'itunes:222', title: 'Real', artist: 'Real Artist', artworkUrl: 'https://evil.example/a.jpg' }], p_missing: [], p_gone: [] });
    assert.equal((await row(api, 't-local')).title, 'Not from Apple');
    const real = (await api.db.query("select title, artwork_url from app.tracks where id = 'itunes:222'")).rows[0];
    assert.equal(real.title, 'Real');
    assert.match(real.artwork_url, /mzstatic/);

    const may = async (role, fn) => (await api.db.query(`select has_function_privilege('${role}', '${fn}', 'execute') as ok`)).rows[0].ok;
    for (const fn of ['public.tracks_to_check(integer)', 'public.tracks_checked(jsonb, text[], text[])']) {
      assert.equal(await may('authenticated', fn), false, `${fn} is not for phones`);
      assert.equal(await may('anon', fn), false);
      assert.equal(await may('service_role', fn), true);
    }
  });

  test("reading Apple's lookup answer", () => {
    const results = [
      { wrapperType: 'track', trackId: 111, trackName: 'Creep', artistName: 'Radiohead', collectionName: 'Pablo Honey', releaseDate: '1993-02-22T08:00:00Z', primaryGenreName: 'Alternative', artworkUrl100: 'https://is1-ssl.mzstatic.com/x/100x100bb.jpg', previewUrl: 'https://audio-ssl.itunes.apple.com/p.m4a' },
      { wrapperType: 'collection', collectionId: 333, collectionName: 'OK Computer', artistName: 'Radiohead', releaseDate: '1997-05-21T07:00:00Z', artworkUrl100: 'https://is1-ssl.mzstatic.com/y/100x100bb.jpg' },
    ];
    assert.deepEqual(fromLookup('itunes:111', results), {
      id: 'itunes:111', sourceId: '111', title: 'Creep', artist: 'Radiohead', album: 'Pablo Honey', year: 1993, genre: 'Alternative',
      artworkUrl: 'https://is1-ssl.mzstatic.com/x/600x600bb.jpg', previewUrl: 'https://audio-ssl.itunes.apple.com/p.m4a',
    });
    const album = fromLookup('itunes-album:333', results);
    assert.equal(album.title, 'OK Computer');
    assert.equal(album.previewUrl, null);
    assert.equal(fromLookup('itunes:333', results), null, 'an album id is not a song id');
    assert.equal(fromLookup('itunes:444', results), null);
  });
});
