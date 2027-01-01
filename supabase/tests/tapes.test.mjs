// Tapes: playlists people share, people asking for one, and the replies.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, track } from './harness.mjs';

const LINK = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M';
const COVER = 'https://i.scdn.co/image/ab67706f00000002';
const TAPE = { p_title: ' walking home ', p_note: 'hood up', p_link: LINK, p_cover: COVER };
const ASK = { p_title: 'something for a breakup', p_note: null, p_link: null, p_cover: null };

async function three() {
  const api = await freshDb({ seed: false });
  const anna = await api.signUp({ handle: 'anna', name: 'Anna Lee' });
  const ben = await api.signUp({ handle: 'ben', name: 'Ben Ito' });
  const cy = await api.signUp({ handle: 'cy', name: 'Cy Park' });
  return { api, anna, ben, cy };
}

describe('tapes', () => {
  test('only takes a playlist link, and a cover from where those services keep them', async () => {
    const { api, anna } = await three();
    await api.as(anna);
    for (const bad of [
      '',
      'https://open.spotify.com/track/37i9dQZF1DXcBWIGoYBM5M',
      'http://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
      'https://open.spotify.com.evil.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
      'https://open.spotify.com@evil.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
      `${LINK}?si=abc`,
      `${LINK}\nhttps://evil.com`,
      'https://music.apple.com/ca/album/souvlaki/123',
      'https://music.apple.com/ca/playlist/../../evil/pl.u-abc123',
      'https://music.youtube.com/playlist?list=PLabcdefghij_-1',
      'javascript:alert(1)',
    ])
      assert.equal(await api.fails('post_tape', { ...TAPE, p_link: bad }), 'bad-link', bad);
    assert.equal(await api.fails('post_tape', { ...TAPE, p_title: '  ' }), 'no-name');
    await api.rpc('post_tape', { ...TAPE, p_link: 'https://music.apple.com/ca/playlist/late-night-%C3%A9t%C3%A9/pl.u-abc123XYZ', p_cover: 'https://evil.com/i.scdn.co/x.jpg' });
    await api.rpc('post_tape', { ...TAPE, p_link: 'https://spotify.link/AbCdEf1234', p_cover: 'https://is1-ssl.mzstatic.com/image/a.jpg' });
    await api.rpc('post_tape', ASK);
    assert.equal(await api.fails('post_tape', ASK), 'too-many'); // three a day, asks included
    assert.deepEqual((await api.rpc('get_tapes', { p_asking: false })).map((t) => t.cover), ['https://is1-ssl.mzstatic.com/image/a.jpg', null]);
  });

  test('everyone sees them, newest first, and can like and reply with words or a song', async () => {
    const { api, anna, ben, cy } = await three();
    await api.as(anna);
    const id = await api.rpc('post_tape', TAPE);
    await api.as(ben);
    const ask = await api.rpc('post_tape', ASK);
    const all = await api.rpc('get_tapes', { p_asking: null });
    assert.deepEqual(all.map((t) => t.title), ['something for a breakup', 'walking home']);
    assert.deepEqual([all[1].mine, all[1].link, all[1].cover, all[0].mine, all[0].link, all[0].cover], [false, LINK, COVER, true, null, null]);
    assert.deepEqual((await api.rpc('get_tapes', { p_asking: true })).map((t) => t.id), [ask]);
    assert.deepEqual((await api.rpc('get_tapes', { p_asking: false })).map((t) => t.id), [id]);
    assert.deepEqual(await api.rpc('get_tape_news'), { week: 2, newest: 'something for a breakup' });

    await api.rpc('like_tape', { p_tape: id, p_on: true });
    await api.rpc('like_tape', { p_tape: id, p_on: true });
    assert.equal(await api.fails('like_tape', { p_tape: ask, p_on: true }), 'own-tape');
    await api.rpc('talk_on_tape', { p_tape: id, p_body: '', p_parent: null, p_track: track('r', 'Portishead', 'Roads') });
    await api.rpc('talk_on_tape', { p_tape: id, p_body: '  ', p_parent: null, p_track: null }); // nothing said, nothing kept
    const got = await api.rpc('get_tape', { p_tape: id });
    assert.deepEqual([got.tape.likes, got.tape.liked, got.tape.replies], [1, true, 1]);
    assert.deepEqual(got.comments.map((c) => [c.person.name, c.body, c.track.title]), [['Ben Ito', '', 'Roads']]);

    await api.as(cy);
    await api.rpc('talk_on_tape', { p_tape: id, p_body: 'yes this', p_parent: got.comments[0].id, p_track: null });
    assert.equal(await api.fails('talk_on_tape', { p_tape: ask, p_body: 'x', p_parent: got.comments[0].id, p_track: null }), 'comment-gone');
    assert.deepEqual((await api.rpc('get_tape', { p_tape: id })).comments[0].replies.map((r) => [r.body, r.track]), [['yes this', null]]);

    await api.rpc('remove_tape', { p_tape: id }); // not theirs: nothing happens
    await api.as(anna);
    await api.rpc('remove_tape', { p_tape: id });
    assert.equal(await api.fails('get_tape', { p_tape: id }), 'no-such-tape');
  });

  test('blocking hides tapes, likes and replies both ways', async () => {
    const { api, anna, ben, cy } = await three();
    await api.as(anna);
    const id = await api.rpc('post_tape', TAPE);
    await api.as(ben);
    await api.rpc('like_tape', { p_tape: id, p_on: true });
    await api.rpc('talk_on_tape', { p_tape: id, p_body: 'hi', p_parent: null, p_track: null });
    await api.as(anna);
    await api.rpc('block_person', { p_person: ben });
    const got = await api.rpc('get_tape', { p_tape: id });
    assert.deepEqual([got.tape.likes, got.tape.replies, got.comments], [0, 0, []]);
    await api.as(ben);
    assert.deepEqual(await api.rpc('get_tapes', { p_asking: null }), []);
    assert.deepEqual(await api.rpc('get_tape_news'), { week: 0, newest: null });
    for (const [fn, args] of [['get_tape', {}], ['like_tape', { p_on: true }], ['talk_on_tape', { p_body: 'x', p_parent: null, p_track: null }]])
      assert.equal(await api.fails(fn, { p_tape: id, ...args }), 'no-such-tape', fn);
    await api.as(cy);
    assert.equal((await api.rpc('get_tapes', { p_asking: null })).length, 1);
  });

  test('a report keeps a copy of the tape, only if it is theirs', async () => {
    const { api, anna, ben, cy } = await three();
    await api.as(anna);
    const id = await api.rpc('post_tape', TAPE);
    await api.as(ben);
    const report = (who) => api.rpc('report_person', { p_person: who, p_reason: 'spam', p_note: '', p_context: { kind: 'tape', id } });
    await report(anna);
    await report(cy);
    const kept = (await api.db.query('select context from app.reports order by id')).rows.map((r) => r.context);
    assert.deepEqual([kept[0].kind, kept[0].title, kept[0].link], ['tape', 'walking home', LINK]);
    assert.equal(kept[1].kind, undefined);
  });
});
