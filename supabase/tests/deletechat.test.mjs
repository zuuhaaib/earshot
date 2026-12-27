// Deleting a chat: one-sided, silent, and not a block.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, track } from './harness.mjs';

/** Anna and Ben, with an accepted song and two messages between them. */
async function talking() {
  const api = await freshDb({ seed: false });
  const anna = await api.signUp({ handle: 'anna' });
  const ben = await api.signUp({ handle: 'ben' });
  await api.as(anna);
  const sent = await api.rpc('send_song', { p_to: ben, p_track: track('s1'), p_note: 'hello' });
  await api.as(ben);
  await api.rpc('answer_song', { p_request: sent.id, p_accept: true });
  await api.rpc('send_message', { p_chat: sent.id, p_body: 'thanks' });
  await api.clock.advance(1000);
  await api.as(anna);
  await api.rpc('send_message', { p_chat: sent.id, p_body: 'any time' });
  await api.clock.advance(1000);
  return { api, anna, ben, chat: sent.id };
}
const bodies = async (api, chat) => (await api.rpc('get_chat', { p_chat: chat })).messages.map((m) => m.body);
const stored = async (api) => (await api.db.query('select count(*)::int as n from app.messages')).rows[0].n;

describe('deleting a chat', () => {
  test('a song with no answer goes from your list but not theirs, and a yes brings the chat back', async () => {
    const api = await freshDb({ seed: false });
    const anna = await api.signUp({ handle: 'anna' });
    const ben = await api.signUp({ handle: 'ben' });
    await api.as(anna);
    const { id } = await api.rpc('send_song', { p_to: ben, p_track: track('s1'), p_note: 'hello' });
    await api.as(ben);
    assert.equal(await api.fails('delete_chat', { p_chat: id }), 'not-your-chat', 'theirs to answer, not delete');
    await api.as(anna);
    await api.rpc('delete_chat', { p_chat: id });
    await api.rpc('delete_chat', { p_chat: id });
    assert.deepEqual((await api.rpc('get_inbox')).sent, []);
    assert.equal((await api.rpc('get_link', { p_person: ben })).kind, 'sent', 'not unsent');

    await api.clock.advance(1000);
    await api.as(ben);
    assert.equal((await api.rpc('get_inbox')).waiting[0].note, 'hello');
    await api.rpc('answer_song', { p_request: id, p_accept: true });
    await api.as(anna);
    const inbox = await api.rpc('get_inbox');
    assert.deepEqual(inbox.chats.map((c) => [c.id, c.unread]), [[id, 1]], 'back, and new');
    assert.equal((await api.rpc('get_chat', { p_chat: id })).opener.note, 'hello');
  });

  test('the number on the inbox tab always agrees with the inbox, and friend requests add one', async () => {
    const { api, anna, ben, chat } = await talking();
    const agrees = async (why) => {
      const { waiting, chats } = await api.rpc('get_inbox');
      const n = waiting.length + chats.filter((c) => c.unread > 0).length;
      assert.equal(await api.rpc('get_inbox_count'), n, why);
      assert.equal(await api.rpc('get_inbox_badge'), n, why);
      return n;
    };
    const seen = {};
    for (const [why, who, fn, args] of [
      ['they wrote', ben, 'send_message', { p_chat: chat, p_body: 'hey' }],
      ['read', anna, 'mark_chat_read', { p_chat: chat }],
      ['you wrote', anna, 'send_message', { p_chat: chat, p_body: 'hi' }],
      ['deleted', anna, 'delete_chat', { p_chat: chat }],
      ['you wrote after deleting', anna, 'send_message', { p_chat: chat, p_body: 'still here' }],
      ['they wrote after deleting', ben, 'send_message', { p_chat: chat, p_body: 'me too' }],
    ]) {
      await api.clock.advance(1000);
      await api.as(who);
      await api.rpc(fn, args);
      await api.as(ben);
      await agrees(`${why}, their side`);
      await api.as(anna);
      seen[why] = await agrees(why);
    }
    assert.deepEqual(Object.values(seen), [1, 0, 0, 0, 0, 1]);

    const cy = await api.signUp({ handle: 'cy' });
    const di = await api.signUp({ handle: 'di' });
    for (const who of [cy, di]) {
      await api.as(who);
      await api.rpc('ask_friend', { p_person: anna });
    }
    await api.as(anna);
    assert.deepEqual([await api.rpc('get_inbox_count'), await api.rpc('get_inbox_badge')], [1, 2], 'two requests count once');
    await api.as(null);
    assert.equal(await api.rpc('get_inbox_badge'), 0);
  });

  test('reading covers what was on your screen, not a message that landed meanwhile', async () => {
    const { api, anna, ben, chat } = await talking();
    const unread = async () => (await api.rpc('get_inbox')).chats[0].unread;
    const say = async (body) => {
      await api.clock.advance(1000);
      await api.as(ben);
      await api.rpc('send_message', { p_chat: chat, p_body: body });
      await api.as(anna);
      return (await api.rpc('get_chat', { p_chat: chat })).messages.at(-1).id;
    };
    const one = await say('one');
    const two = await say('two');
    await api.clock.advance(1000);
    assert.equal(await unread(), 2);
    await api.rpc('mark_chat_read', { p_chat: chat, p_seen: one });
    assert.equal(await unread(), 1, 'the second is still news');
    await api.rpc('mark_chat_read', { p_chat: chat, p_seen: two });
    assert.equal(await unread(), 0);
    await api.rpc('mark_chat_read', { p_chat: chat, p_seen: one });
    assert.equal(await unread(), 0, 'a late answer never makes it unread again');
    await say('three');
    await api.rpc('mark_chat_read', { p_chat: chat, p_seen: 'nonsense' });
    assert.equal(await unread(), 1);
    await api.rpc('mark_chat_read', { p_chat: chat });
    assert.equal(await unread(), 0, 'older apps: everything so far');

    // a brand new chat, opened with nothing in it
    const cy = await api.signUp({ handle: 'cy' });
    await api.as(anna);
    const sent = await api.rpc('send_song', { p_to: cy, p_track: track('s2'), p_note: null });
    await api.clock.advance(1000);
    await api.as(cy);
    await api.rpc('answer_song', { p_request: sent.id, p_accept: true });
    await api.clock.advance(1000);
    await api.rpc('send_message', { p_chat: sent.id, p_body: 'first' });
    await api.as(anna);
    const fresh = async () => (await api.rpc('get_inbox')).chats.find((c) => c.id === sent.id).unread;
    await api.rpc('mark_chat_read', { p_chat: sent.id, p_seen: '' });
    assert.equal(await fresh(), 1, 'the first message came after you looked');
  });

  test('a declined song you deleted stays gone', async () => {
    const api = await freshDb({ seed: false });
    const anna = await api.signUp({ handle: 'anna' });
    const ben = await api.signUp({ handle: 'ben' });
    await api.as(anna);
    const { id } = await api.rpc('send_song', { p_to: ben, p_track: track('s1'), p_note: null });
    await api.as(ben);
    await api.rpc('answer_song', { p_request: id, p_accept: false });
    await api.as(anna);
    await api.rpc('delete_chat', { p_chat: id });
    const inbox = await api.rpc('get_inbox');
    assert.deepEqual([inbox.sent, inbox.chats], [[], []]);
  });

  test('empties it for you and takes it out of your inbox, and leaves theirs alone', async () => {
    const { api, anna, ben, chat } = await talking();
    await api.as(anna);
    await api.rpc('delete_chat', { p_chat: chat });
    assert.deepEqual((await api.rpc('get_inbox')).chats, []);
    assert.equal(await api.rpc('get_inbox_count'), 0);
    assert.deepEqual(await bodies(api, chat), []);

    await api.as(ben);
    assert.equal((await api.rpc('get_inbox')).chats.length, 1);
    assert.deepEqual(await bodies(api, chat), ['thanks', 'any time']);
    assert.equal(await stored(api), 2, 'nothing of his was removed');
  });

  test('is not a block: you still see each other, and a new message brings the chat back with only what is new', async () => {
    const { api, anna, ben, chat } = await talking();
    await api.as(anna);
    await api.rpc('delete_chat', { p_chat: chat });
    assert.equal((await api.rpc('get_link', { p_person: ben })).kind, 'chat');
    assert.notEqual(await api.rpc('get_person', { p_id: ben }), null);
    assert.deepEqual(await api.rpc('get_blocked'), []);

    await api.clock.advance(1000);
    await api.as(ben);
    await api.rpc('send_message', { p_chat: chat, p_body: 'still there?' });
    await api.as(anna);
    const inbox = await api.rpc('get_inbox');
    assert.deepEqual(inbox.chats.map((c) => [c.last.text, c.unread]), [['still there?', 1]]);
    assert.deepEqual(await bodies(api, chat), ['still there?']);
    assert.deepEqual(await (async () => { await api.as(ben); return bodies(api, chat); })(), ['thanks', 'any time', 'still there?']);
  });

  test('lets you start again yourself, with a message or a song', async () => {
    const { api, anna, ben, chat } = await talking();
    await api.as(anna);
    await api.rpc('delete_chat', { p_chat: chat });
    await api.clock.advance(1000);
    const again = await api.rpc('send_song', { p_to: ben, p_track: track('s2'), p_note: 'one more' });
    assert.deepEqual(again, { kind: 'chat', id: chat });
    assert.equal((await api.rpc('get_inbox')).chats.length, 1);
    assert.deepEqual(await bodies(api, chat), ['one more']);
  });

  test('tells the other person nothing', async () => {
    const { api, anna, ben, chat } = await talking();
    await api.notices();
    await api.as(anna);
    await api.rpc('delete_chat', { p_chat: chat });
    assert.ok(!(await api.notices()).some((n) => n.startsWith(`person:${ben}`)));
  });

  test('removes the old messages for good once both people have deleted it', async () => {
    const { api, anna, ben, chat } = await talking();
    await api.as(anna);
    await api.rpc('delete_chat', { p_chat: chat });
    await api.clock.advance(1000);
    await api.as(ben);
    await api.rpc('send_message', { p_chat: chat, p_body: 'after anna deleted' });
    await api.clock.advance(1000);
    assert.equal(await stored(api), 3);
    await api.rpc('delete_chat', { p_chat: chat });
    // Ben can see nothing; Anna can still see the one sent after her delete, so only that survives
    assert.equal(await stored(api), 1);
    await api.as(anna);
    assert.deepEqual(await bodies(api, chat), ['after anna deleted']);
  });

  test('only works on a chat you are in', async () => {
    const { api, chat } = await talking();
    await api.signUp({ handle: 'carl' });
    assert.equal(await api.fails('delete_chat', { p_chat: chat }), 'not-your-chat');
    assert.equal(await api.fails('delete_chat', { p_chat: 'nonsense' }), 'not-your-chat');
    await api.as(null);
    assert.equal(await api.fails('delete_chat', { p_chat: chat }), 'not-signed-in');
  });
});
