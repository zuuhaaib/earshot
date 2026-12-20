// Jams: a room around someone's Spotify Jam, open to anyone, with a chat.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, MIN, track } from './harness.mjs';

const LINK = 'https://spotify.link/AbCdEf1234';
const QW = { p_area: 'to-queen-west', p_source: 'gps' };

async function three() {
  const api = await freshDb({ seed: false });
  const anna = await api.signUp({ handle: 'anna', name: 'Anna Lee' });
  const ben = await api.signUp({ handle: 'ben', name: 'Ben Ito' });
  const cy = await api.signUp({ handle: 'cy', name: 'Cy Park' });
  return { api, anna, ben, cy };
}

describe('jams', () => {
  test('only takes a Spotify Jam link', async () => {
    const { api, anna } = await three();
    await api.as(anna);
    for (const bad of [
      'https://open.spotify.com/track/abc123',
      'http://spotify.link/AbCdEf1234',
      'https://evil.com/spotify.link/AbCdEf',
      'spotify.link/AbCdEf1234',
      '',
      // tricks that send you somewhere else
      'https://spotify.link.evil.com/AbCdEf1234',
      'https://open.spotify.com@evil.com/socialsession/abcdef',
      'https://spotify.link/AbCdEf1234#@evil.com',
      'https://spotify.link/AbCdEf1234?$fallback_url=https://evil.com',
      'https://spotify.link/AbCdEf1234?%24fallback_url=evil.com',
      'https://spotify.link/AbCdEf1234\nhttps://evil.com',
      'javascript:alert(1)//spotify.link/AbCdEf',
      'https://spotify.link/AbCdEf1234/../../evil',
      'https://sp\u043etify.link/AbCdEf1234', // a Cyrillic o
    ])
      assert.equal(await api.fails('start_jam', { p_name: 'late night', p_link: bad }), 'bad-link', bad);
    assert.equal(await api.fails('start_jam', { p_name: '  ', p_link: LINK }), 'no-name');
    assert.ok(await api.rpc('start_jam', { p_name: 'late night', p_link: 'https://open.spotify.com/socialsession/9xYz12AbCd?si=abc' }));
  });

  test('anyone can walk in, see who is here and what the host has on, and talk', async () => {
    const { api, anna, ben } = await three();
    await api.as(anna);
    await api.rpc('set_area', QW);
    await api.rpc('set_sharing', { p_on: true });
    await api.rpc('set_now_playing', { p_track: track('t1', 'Slowdive', 'Alison'), p_note: null });
    const id = await api.rpc('start_jam', { p_name: 'shoegaze hours', p_link: LINK });

    await api.as(ben);
    const [listed] = await api.rpc('get_jams');
    assert.deepEqual([listed.id, listed.name, listed.host.name, listed.here, listed.playing.title], [id, 'shoegaze hours', 'Anna Lee', 1, 'Alison']);
    const jam = await api.rpc('get_jam', { p_jam: id });
    assert.deepEqual([jam.link, jam.mine, jam.here.length], [LINK, false, 2]);
    await api.rpc('say_in_jam', { p_jam: id, p_body: '  this bridge  ' });
    await api.rpc('say_in_jam', { p_jam: id, p_body: '   ' }); // nothing said, nothing kept
    await api.as(anna);
    const seen = await api.rpc('get_jam', { p_jam: id });
    assert.equal(seen.mine, true);
    assert.deepEqual(seen.messages.map((m) => [m.person.name, m.body, m.mine]), [['Ben Ito', 'this bridge', false]]);
    // answering a message; an id that isn't one of this jam's is dropped, not an error
    await api.rpc('say_in_jam', { p_jam: id, p_body: 'right??', p_reply_to: seen.messages[0].id });
    await api.rpc('say_in_jam', { p_jam: id, p_body: 'hm', p_reply_to: '999999' });
    const [, answer, stray] = (await api.rpc('get_jam', { p_jam: id })).messages;
    assert.deepEqual([answer.replyTo.id, answer.replyTo.person.name, answer.replyTo.body, answer.replyTo.mine], [seen.messages[0].id, 'Ben Ito', 'this bridge', false]);
    assert.equal(stray.replyTo, null);

    // off air, the song isn't shown
    await api.rpc('set_sharing', { p_on: false });
    assert.equal((await api.rpc('get_jam', { p_jam: id })).playing, null);
  });

  test('ends when the host ends it, or after half an hour of nothing', async () => {
    const { api, anna, ben } = await three();
    await api.as(anna);
    const id = await api.rpc('start_jam', { p_name: 'one', p_link: LINK });
    // a second one ends the first
    const two = await api.rpc('start_jam', { p_name: 'two', p_link: LINK });
    await api.as(ben);
    assert.equal(await api.fails('get_jam', { p_jam: id }), 'jam-over');
    assert.deepEqual((await api.rpc('get_jams')).map((j) => j.id), [two]);
    assert.equal(await api.fails('end_jam', { p_jam: two }) ?? 'ok', 'ok'); // not his: nothing happens
    assert.equal((await api.rpc('get_jams')).length, 1);

    await api.clock.advance(29 * MIN);
    await api.rpc('get_jam', { p_jam: two }); // opening it keeps it going
    await api.clock.advance(29 * MIN);
    assert.equal((await api.rpc('get_jams')).length, 1);
    await api.clock.advance(2 * MIN);
    assert.deepEqual(await api.rpc('get_jams'), []);
    assert.equal(await api.fails('say_in_jam', { p_jam: two, p_body: 'hello?' }), 'jam-over');

    await api.as(anna);
    const three_ = await api.rpc('start_jam', { p_name: 'three', p_link: LINK });
    await api.rpc('end_jam', { p_jam: three_ });
    await api.as(ben);
    assert.equal(await api.fails('get_jam', { p_jam: three_ }), 'jam-over');
  });

  test('the host can put someone out, and blocks hide people both ways', async () => {
    const { api, anna, ben, cy } = await three();
    await api.as(anna);
    const id = await api.rpc('start_jam', { p_name: 'room', p_link: LINK });
    await api.as(ben);
    await api.rpc('say_in_jam', { p_jam: id, p_body: 'spam spam' });
    assert.equal(await api.fails('remove_from_jam', { p_jam: id, p_person: anna }), 'not-yours');
    await api.as(anna);
    await api.rpc('remove_from_jam', { p_jam: id, p_person: ben });
    await api.as(ben);
    assert.equal(await api.fails('get_jam', { p_jam: id }), 'removed');
    assert.equal(await api.fails('say_in_jam', { p_jam: id, p_body: 'let me back' }), 'removed');
    assert.deepEqual(await api.rpc('get_jams'), []);

    await api.as(cy);
    await api.rpc('say_in_jam', { p_jam: id, p_body: 'hi' });
    await api.rpc('block_person', { p_person: anna });
    assert.deepEqual(await api.rpc('get_jams'), []);
    assert.equal(await api.fails('get_jam', { p_jam: id }), 'no-such-jam');
  });

  test('leaving takes you off the list straight away; the host ends it instead', async () => {
    const { api, anna, ben } = await three();
    await api.as(anna);
    const id = await api.rpc('start_jam', { p_name: 'room', p_link: LINK });
    await api.as(ben);
    await api.rpc('get_jam', { p_jam: id });
    await api.rpc('leave_jam', { p_jam: id });
    await api.as(anna);
    assert.deepEqual((await api.rpc('get_jam', { p_jam: id })).here.map((p) => p.id), [anna]);
    assert.equal((await api.rpc('get_jams'))[0].here, 1);
    await api.as(ben); // can walk back in
    assert.equal((await api.rpc('get_jam', { p_jam: id })).here.length, 2);
  });

  test('someone with the app closed still counts while they play what the host has on', async () => {
    const { api, anna, ben, cy } = await three();
    await api.as(anna);
    await api.rpc('set_now_playing', { p_track: track('t1', 'Slowdive', 'Alison'), p_note: null });
    const id = await api.rpc('start_jam', { p_name: 'room', p_link: LINK });
    for (const u of [ben, cy]) {
      await api.as(u);
      await api.rpc('get_jam', { p_jam: id });
    }
    await api.as(ben); // playing along
    await api.rpc('set_now_playing', { p_track: track('t1', 'Slowdive', 'Alison'), p_note: null });
    await api.as(cy); // something else
    await api.rpc('set_now_playing', { p_track: track('t2', 'Ride', 'Vapour Trail'), p_note: null });

    await api.clock.advance(15 * MIN); // everyone's closed the app
    await api.as(cy);
    const [listed] = await api.rpc('get_jams');
    assert.equal(listed.here, 2); // anna and ben, both on Alison

    await api.as(ben); // stops playing: gone from the count
    await api.rpc('set_now_playing', { p_track: null, p_note: null });
    await api.as(cy);
    assert.equal((await api.rpc('get_jams'))[0].here, 1);
  });

  test('holds 30: the next person is turned away until a spot frees, but the host and anyone in always get in', async () => {
    const { api, anna, ben, cy } = await three();
    await api.as(anna);
    const id = await api.rpc('start_jam', { p_name: 'packed', p_link: LINK });
    await api.as(ben);
    await api.rpc('get_jam', { p_jam: id });
    for (let i = 0; i < 28; i++) {
      await api.as(await api.signUp({ handle: `fan${i}`, name: `Fan ${i}` }));
      await api.rpc('get_jam', { p_jam: id });
    }
    await api.as(cy); // the 31st
    assert.equal(await api.fails('get_jam', { p_jam: id }), 'jam-full');
    assert.equal(await api.fails('say_in_jam', { p_jam: id, p_body: 'let me in' }), 'jam-full');
    await api.as(ben); // already in
    assert.equal((await api.rpc('get_jam', { p_jam: id })).here.length, 30);
    await api.as(anna); // the host
    await api.rpc('get_jam', { p_jam: id });

    await api.clock.advance(9 * MIN); // ben and anna keep it open; everyone else drifts off
    await api.as(ben);
    await api.rpc('get_jam', { p_jam: id });
    await api.as(anna);
    await api.rpc('get_jam', { p_jam: id });
    await api.clock.advance(2 * MIN);
    await api.as(cy);
    assert.equal((await api.rpc('get_jam', { p_jam: id })).here.length, 3);
  });

  test('a flood is stopped, and a report carries the message and what came before it', async () => {
    const { api, anna, ben } = await three();
    await api.as(anna);
    const id = await api.rpc('start_jam', { p_name: 'room', p_link: LINK });
    await api.as(ben);
    for (let i = 0; i < 20; i++) await api.rpc('say_in_jam', { p_jam: id, p_body: `msg ${i}` });
    assert.equal(await api.fails('say_in_jam', { p_jam: id, p_body: 'one more' }), 'too-many');
    await api.clock.advance(MIN + 1);
    await api.rpc('say_in_jam', { p_jam: id, p_body: 'ok now' });

    await api.as(anna);
    const msg = (await api.rpc('get_jam', { p_jam: id })).messages.at(-1);
    await api.rpc('report_person', { p_person: ben, p_reason: 'spam', p_note: null, p_context: { kind: 'jam', id: msg.id } });
    const [r] = (await api.db.query('select context as copy from app.reports')).rows;
    assert.deepEqual([r.copy.kind, r.copy.name, r.copy.body, r.copy.messages.length], ['jam', 'room', 'ok now', 20]);
  });
});
