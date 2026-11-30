// Push notifications: who is told what, and who is never told anything.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, MIN, track } from './harness.mjs';

// pg_net, stood in for: outgoing requests are written down instead of sent.
const PG_NET = `
  create schema if not exists net;
  create table net.sent (url text, body jsonb);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000)
    returns bigint language plpgsql as $$ begin insert into net.sent values (url, body); return 1; end $$;
`;
const TOKEN_A = 'ExponentPushToken[anna-phone]';
const TOKEN_B = 'ExponentPushToken[ben-phone]';

async function twoPhones() {
  const api = await freshDb({ seed: false });
  await api.db.exec(PG_NET);
  const anna = await api.signUp({ handle: 'anna', name: 'Anna Lee' });
  await api.rpc('register_push_token', { p_token: TOKEN_A });
  const ben = await api.signUp({ handle: 'ben', name: 'Ben Ito' });
  await api.rpc('register_push_token', { p_token: TOKEN_B });
  return { api, anna, ben };
}
/** Notifications sent since last asked, as [token, title, body, url]. */
async function pushes(api) {
  const rows = (await api.db.query("select body from net.sent where url = 'https://exp.host/--/api/v2/push/send'")).rows;
  await api.db.exec('delete from net.sent');
  return rows.flatMap((r) => r.body.map((m) => [m.to, m.title, m.body, m.data.url]));
}

describe('push notifications', () => {
  test('a song, a yes and a message each reach the right phone', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(anna);
    const sent = await api.rpc('send_song', { p_to: ben, p_track: track('t1', 'Big Thief', 'Not'), p_note: 'this one' });
    assert.deepEqual(await pushes(api), [[TOKEN_B, 'Anna Lee sent you a song', 'Not. Yes, or let it pass.', '/inbox']]);

    await api.as(ben);
    await api.rpc('answer_song', { p_request: sent.id, p_accept: true });
    assert.deepEqual(await pushes(api), [[TOKEN_A, 'Ben Ito said yes', 'To Not. Your chat is open.', `/chat/${sent.id}`]]);

    await api.rpc('send_message', { p_chat: sent.id, p_body: 'see you at the show' });
    assert.deepEqual(await pushes(api), [[TOKEN_A, 'Ben Ito', 'see you at the show', `/chat/${sent.id}`]]);

    await api.clock.advance(MIN);
    await api.rpc('send_message', { p_chat: sent.id, p_body: 'x'.repeat(300) });
    assert.equal((await pushes(api))[0][2], `${'x'.repeat(179)}…`, 'a long message is cut short');
  });

  test('a no is never announced', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(anna);
    const sent = await api.rpc('send_song', { p_to: ben, p_track: track('t1'), p_note: null });
    await pushes(api);
    await api.as(ben);
    await api.rpc('answer_song', { p_request: sent.id, p_accept: false });
    assert.deepEqual(await pushes(api), []);
  });

  test('someone you blocked can still type, but you are never notified', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(anna);
    const sent = await api.rpc('send_song', { p_to: ben, p_track: track('t1'), p_note: null });
    await api.as(ben);
    await api.rpc('answer_song', { p_request: sent.id, p_accept: true });
    await api.as(anna);
    await api.rpc('block_person', { p_person: ben });
    await pushes(api);
    await api.as(ben);
    await api.rpc('send_message', { p_chat: sent.id, p_body: 'hello?' });
    assert.deepEqual(await pushes(api), []);
  });

  test('a phone goes with whoever is logged in on it, and logging out stops it', async () => {
    const { api, anna, ben } = await twoPhones();
    // Ben logs in on Anna's phone: that phone is now his
    await api.as(ben);
    await api.rpc('register_push_token', { p_token: TOKEN_A });
    await api.as(anna);
    await api.rpc('send_song', { p_to: ben, p_track: track('t1'), p_note: null });
    assert.deepEqual((await pushes(api)).map((p) => p[0]).sort(), [TOKEN_A, TOKEN_B]);

    await api.as(ben);
    await api.rpc('forget_push_token', { p_token: TOKEN_A });
    await api.rpc('forget_push_token', { p_token: 'ExponentPushToken[someone-else]' }); // not his: nothing happens
    await api.as(anna);
    await api.rpc('send_message', { p_chat: 'x', p_body: 'x' }).catch(() => {});
    const remaining = (await api.db.query('select token from app.push_tokens order by token')).rows.map((r) => r.token);
    assert.deepEqual(remaining, [TOKEN_B]);
  });

  test('only real tokens, only from signed-in people, and deleting the account removes them', async () => {
    const { api, anna } = await twoPhones();
    await api.as(anna);
    assert.equal(await api.fails('register_push_token', { p_token: 'https://evil.example' }), 'bad-token');
    await api.as(null);
    assert.equal(await api.fails('register_push_token', { p_token: TOKEN_A }), 'not-signed-in');
    await api.as(anna);
    await api.rpc('delete_account');
    assert.equal((await api.db.query('select count(*)::int as n from app.push_tokens')).rows[0].n, 1);
  });

  test('a broken push service never stops a song being sent', async () => {
    const api = await freshDb({ seed: false }); // no pg_net here at all
    const anna = await api.signUp({ handle: 'anna' });
    const ben = await api.signUp({ handle: 'ben' });
    await api.rpc('register_push_token', { p_token: TOKEN_B });
    await api.as(anna);
    assert.equal(await api.fails('send_song', { p_to: ben, p_track: track('t1'), p_note: null }), null);
  });
});

describe('guestbook notifications and notification settings', () => {
  test('signing a guestbook tells its owner and opens it at the guestbook; re-signing within the hour stays quiet', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(ben);
    await api.rpc('sign_guestbook', { p_person: anna, p_track: track('t1'), p_why: 'your wall is unreal' });
    assert.deepEqual(await pushes(api), [[TOKEN_A, 'Ben Ito signed your guestbook', 'your wall is unreal', `/room/${anna}?show=guestbook`]]);

    await api.clock.advance(10 * MIN);
    await api.rpc('sign_guestbook', { p_person: anna, p_track: track('t2'), p_why: 'actually this one' });
    assert.deepEqual(await pushes(api), [], 'a quick re-sign does not buzz again');

    await api.clock.advance(2 * 60 * MIN);
    await api.rpc('sign_guestbook', { p_person: anna, p_track: track('t3'), p_why: 'back again' });
    assert.equal((await pushes(api)).length, 1);
  });

  test('each kind can be turned off on its own, and still shows in the app', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(anna);
    assert.deepEqual((await api.rpc('get_session')).notify, { songs: true, messages: true, guestbook: true });
    await api.rpc('set_notify', { p_kind: 'guestbook', p_on: false });
    await api.rpc('set_notify', { p_kind: 'songs', p_on: false });
    assert.deepEqual((await api.rpc('get_session')).notify, { songs: false, messages: true, guestbook: false });
    assert.equal(await api.fails('set_notify', { p_kind: 'everything', p_on: false }), 'bad-kind');

    await api.as(ben);
    await api.rpc('sign_guestbook', { p_person: anna, p_track: track('t1'), p_why: 'hi' });
    const sent = await api.rpc('send_song', { p_to: anna, p_track: track('t2'), p_note: null });
    assert.deepEqual(await pushes(api), [], 'guestbook and songs are off for Anna');
    assert.ok(sent.id, 'the song still arrived');

    await api.as(anna);
    await api.rpc('answer_song', { p_request: sent.id, p_accept: true });
    assert.equal((await pushes(api)).length, 1, 'Ben still hears the yes: his settings are on');
    await api.as(ben);
    await api.rpc('send_message', { p_chat: sent.id, p_body: 'hey' });
    assert.deepEqual((await pushes(api)).map((p) => p[0]), [TOKEN_A], 'messages are still on for Anna');
  });
});

describe('muting a chat', () => {
  test('a muted chat stops buzzing for you only, nobody is told, and only your own chats can be muted', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(anna);
    const chat = await api.rpc('send_song', { p_to: ben, p_track: track('t1'), p_note: null });
    await api.as(ben);
    await api.rpc('answer_song', { p_request: chat.id, p_accept: true });
    await pushes(api);

    await api.as(anna);
    await api.rpc('set_chat_muted', { p_chat: chat.id, p_on: true });
    assert.equal((await api.rpc('get_chat', { p_chat: chat.id })).muted, true);
    await api.as(ben);
    assert.equal((await api.rpc('get_chat', { p_chat: chat.id })).muted, false, 'Ben is not told');
    await api.rpc('send_message', { p_chat: chat.id, p_body: 'you there?' });
    assert.deepEqual(await pushes(api), [], 'Anna muted it');
    await api.as(anna);
    assert.equal((await api.rpc('get_chat', { p_chat: chat.id })).messages.length, 1, 'the message still arrived');

    await api.clock.advance(MIN);
    await api.rpc('send_message', { p_chat: chat.id, p_body: 'yes!' });
    assert.equal((await pushes(api)).length, 1, 'Ben still hears Anna');

    await api.rpc('set_chat_muted', { p_chat: chat.id, p_on: false });
    await api.as(ben);
    await api.clock.advance(MIN);
    await api.rpc('send_message', { p_chat: chat.id, p_body: 'great' });
    assert.equal((await pushes(api)).length, 1, 'unmuted, it buzzes again');

    await api.signUp({ handle: 'stranger' });
    assert.equal(await api.fails('set_chat_muted', { p_chat: chat.id, p_on: true }), 'not-your-chat');
  });
});
