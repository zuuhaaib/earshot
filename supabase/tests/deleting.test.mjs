// Taking back what you said: comments, replies, threads, guestbook entries, chat messages. Only ever your own.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, START, track } from './harness.mjs';

describe('deleting your own things', () => {
  test('bracket comments and the replies under them', async () => {
    const api = await freshDb({ seed: false });
    const ana = await api.signUp({ handle: 'ana' });
    await api.db.exec(`select app.make_bracket_host('ana')`);
    const id = (await api.db.query(`select app.make_bracket('t', 'song', to_timestamp($1::double precision / 1000), 4, 1) as id`, [START + 3_600_000])).rows[0].id;
    for (const t of ['t1', 't2', 't3', 't4']) await api.rpc('nominate', { p_bracket: id, p_track: track(t) });
    await api.clock.set(START + 3_600_000);
    const [m] = (await api.rpc('get_brackets')).current.matchups;
    await api.rpc('talk_on_matchup', { p_matchup: m.id, p_body: 'first', p_parent: null });
    const [c] = await api.rpc('get_matchup_talk', { p_matchup: m.id });
    await api.signUp({ handle: 'bea' });
    await api.rpc('talk_on_matchup', { p_matchup: m.id, p_body: 'reply', p_parent: c.id });
    const talk = async () => api.rpc('get_matchup_talk', { p_matchup: m.id });

    await api.rpc('delete_talk', { p_id: c.id });
    assert.equal((await talk()).length, 1, 'not hers to delete');
    await api.rpc('delete_talk', { p_id: (await talk())[0].replies[0].id });
    assert.equal((await talk())[0].replies.length, 0, 'her own reply goes');
    await api.as(ana);
    await api.rpc('delete_talk', { p_id: c.id });
    assert.deepEqual(await talk(), []);
  });

  test('threads and their replies', async () => {
    const api = await freshDb({ seed: false });
    const ana = await api.signUp({ handle: 'ana' });
    const tid = await api.rpc('start_thread', { p_artist: 'Geese', p_title: 'best album', p_body: '' });
    await api.signUp({ handle: 'bea' });
    await api.rpc('reply_to_thread', { p_thread: tid, p_body: 'projector', p_track: null });
    await api.rpc('reply_to_thread', { p_thread: tid, p_body: '3D country', p_track: null });
    const thread = async () => api.rpc('get_thread', { p_thread: tid });

    await api.rpc('delete_thread', { p_thread: tid });
    assert.ok(await thread(), 'not hers to delete');
    await api.rpc('delete_reply', { p_reply: (await thread()).replies[0].id });
    assert.deepEqual((await thread()).replies.map((r) => r.body), ['3D country']);
    await api.as(ana);
    await api.rpc('delete_reply', { p_reply: (await thread()).replies[0].id });
    assert.equal((await thread()).replies.length, 1, 'not ana’s reply');
    await api.rpc('delete_thread', { p_thread: tid });
    assert.equal(await thread(), null);
  });

  test('unsending a chat message, and taking back a guestbook entry', async () => {
    const api = await freshDb({ seed: false });
    const a = await api.signUp({ handle: 'anna' });
    const b = await api.signUp({ handle: 'ben' });
    await api.as(a);
    const sent = await api.rpc('send_song', { p_to: b, p_track: track('t1'), p_note: null });
    await api.as(b);
    await api.rpc('answer_song', { p_request: sent.id, p_accept: true });
    await api.rpc('send_message', { p_chat: sent.id, p_body: 'oops wrong chat' });
    const [msg] = (await api.rpc('get_chat', { p_chat: sent.id })).messages;
    await api.as(a);
    await api.rpc('unsend_message', { p_message: msg.id });
    assert.equal((await api.rpc('get_chat', { p_chat: sent.id })).messages.length, 1, 'only the sender can unsend');
    await api.as(b);
    await api.rpc('unsend_message', { p_message: msg.id });
    await api.as(a);
    assert.equal((await api.rpc('get_chat', { p_chat: sent.id })).messages.length, 0, 'gone for both');

    await api.rpc('sign_guestbook', { p_person: b, p_track: track('t2'), p_why: 'hi' });
    const book = async () => (await api.rpc('get_room', { p_person: b })).room.sections.find((s) => s.kind === 'guestbook').entries;
    assert.equal((await book()).length, 1);
    await api.rpc('unsign_guestbook', { p_person: b });
    assert.deepEqual(await book(), []);
  });
});
