// Push notifications: who is told what, and who is never told anything.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, MIN, START, track } from './harness.mjs';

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
  test('nobody you blocked can buzz you with a yes', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(anna);
    const sent = await api.rpc('send_song', { p_to: ben, p_track: track('t1'), p_note: null });
    await api.rpc('block_person', { p_person: ben });
    await pushes(api);
    await api.as(ben);
    await api.rpc('answer_song', { p_request: sent.id, p_accept: true });
    assert.deepEqual(await pushes(api), []);
  });

  test('a message about a post says so, waits for a yes like a song does, and needs words', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(anna);
    const sent = await api.rpc('send_song', { p_to: ben, p_track: track('t1', 'Big Thief', 'Not'), p_note: 'same here', p_reply: 'post' });
    assert.equal(sent.kind, 'request');
    assert.deepEqual(await pushes(api), [[TOKEN_B, 'Anna Lee messaged you about your post', 'Not. Yes, or let it pass.', '/inbox']]);
    assert.equal(await api.fails('send_song', { p_to: ben, p_track: track('t1'), p_note: 'again', p_reply: 'guestbook' }), 'already-sent');
    await api.as(ben);
    const [waiting] = (await api.rpc('get_inbox')).waiting;
    assert.deepEqual([waiting.reply, waiting.note], ['post', 'same here']);
    await api.rpc('answer_song', { p_request: sent.id, p_accept: true });
    assert.equal((await api.rpc('get_chat', { p_chat: sent.id })).opener.reply, 'post');
    // already talking: it goes straight into the chat
    assert.deepEqual(await api.rpc('send_song', { p_to: anna, p_track: track('t2'), p_note: 'ha', p_reply: 'guestbook' }), { kind: 'chat', id: sent.id });

    const cy = await api.signUp({ handle: 'cy' });
    await api.rpc('send_song', { p_to: ben, p_track: track('t1'), p_note: ' ', p_reply: 'post' });
    await api.as(ben);
    assert.equal((await api.rpc('get_inbox')).waiting.find((r) => r.from.id === cy).reply, null, 'no words: just a song');
  });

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

  test('under a guestbook note only the owner and the signer talk; everyone can read; signing again starts fresh', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(ben);
    await api.rpc('sign_guestbook', { p_person: anna, p_track: track('t1'), p_why: 'your wall is unreal' });
    await pushes(api);

    await api.as(anna);
    await api.rpc('talk_on_guestbook', { p_person: anna, p_signer: ben, p_body: 'ok you were right about this one', p_parent: null });
    assert.deepEqual(await pushes(api), [[TOKEN_B, 'Anna Lee replied to your guestbook note', 'ok you were right about this one', `/guestbook/${anna}?from=${ben}`]]);
    const first = (await api.rpc('get_guestbook_talk', { p_person: anna, p_signer: ben })).comments[0];
    await api.as(ben);
    await api.rpc('talk_on_guestbook', { p_person: anna, p_signer: ben, p_body: 'told you', p_parent: first.id });
    assert.deepEqual((await pushes(api)).map((p) => p.slice(0, 2)), [[TOKEN_A, 'Ben Ito replied about their guestbook note']]);
    await api.rpc('talk_on_guestbook', { p_person: anna, p_signer: ben, p_body: 'also', p_parent: null });
    assert.deepEqual(await pushes(api), [], 'one buzz every ten minutes from the same person');

    // a third person reads it, and the room counts it, but can't join in
    await api.signUp({ handle: 'cy', name: 'Cy Park' });
    const seen = await api.rpc('get_guestbook_talk', { p_person: anna, p_signer: ben });
    assert.deepEqual([seen.canTalk, seen.entry.person.name, seen.entry.why, seen.comments.length, seen.comments[0].replies[0].body], [false, 'Ben Ito', 'your wall is unreal', 2, 'told you']);
    const book = (await api.rpc('get_room', { p_person: anna })).room.sections.find((x) => x.kind === 'guestbook');
    assert.equal(book.entries[0].talk, 3);
    assert.equal(await api.fails('talk_on_guestbook', { p_person: anna, p_signer: ben, p_body: 'me too', p_parent: null }), 'not-yours');

    await api.as(ben);
    await api.rpc('sign_guestbook', { p_person: anna, p_track: track('t2'), p_why: 'new pick' });
    assert.equal((await api.rpc('get_guestbook_talk', { p_person: anna, p_signer: ben })).comments.length, 0);
    await api.rpc('unsign_guestbook', { p_person: anna });
    assert.equal(await api.fails('get_guestbook_talk', { p_person: anna, p_signer: ben }), 'no-such-entry');
  });

  test('each kind can be turned off on its own, and still shows in the app', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(anna);
    assert.deepEqual((await api.rpc('get_session')).notify, { songs: true, messages: true, guestbook: true, brackets: true, likes: true, friends: true, jams: true });
    await api.rpc('set_notify', { p_kind: 'guestbook', p_on: false });
    await api.rpc('set_notify', { p_kind: 'songs', p_on: false });
    assert.deepEqual((await api.rpc('get_session')).notify, { songs: false, messages: true, guestbook: false, brackets: true, likes: true, friends: true, jams: true });
    assert.equal(await api.fails('set_notify', { p_kind: 'everything', p_on: false }), 'bad-kind');
    const all = (on) => ({ songs: on, messages: on, guestbook: on, brackets: on, likes: on, friends: on, jams: on });
    const before = (await api.rpc('get_session')).notify;
    for (const on of [true, false]) {
      await api.rpc('set_notify', { p_kind: 'all', p_on: on });
      assert.deepEqual((await api.rpc('get_session')).notify, all(on), 'the master switch');
    }
    await api.as(ben);
    assert.deepEqual((await api.rpc('get_session')).notify, all(true), 'nobody else’s');
    await api.as(anna);
    for (const [kind, on] of Object.entries(before)) await api.rpc('set_notify', { p_kind: kind, p_on: on });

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

describe('likes on city posts', () => {
  test('count once each, tell the author who, and never pile up', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(anna);
    const id = await api.rpc('post_to_city', { p_track: track('t1', 'Big Thief', 'Not'), p_note: 'loud' });
    const seen = async () => (await api.rpc('get_city_feed', { p_scope: 'Toronto' })).posts.map((p) => [p.likes, p.liked]);
    const like = (on) => api.rpc('like_post', { p_post: id, p_on: on });
    assert.equal(await api.fails('like_post', { p_post: id, p_on: true }), 'own-post');
    assert.equal(await api.fails('like_post', { p_post: '999', p_on: true }), 'no-such-post');
    assert.equal(await api.fails('like_post', { p_post: 'x', p_on: true }), 'no-such-post');

    await api.as(ben);
    await like(true);
    await like(true);
    assert.deepEqual(await seen(), [[1, true]]);
    assert.deepEqual(await pushes(api), [[TOKEN_A, 'Ben Ito liked your post', 'Not by Big Thief', `/city?post=${id}`]]);
    const who = async () => (await api.rpc('get_post_likes', { p_post: id }))?.people.map((p) => p.id);
    assert.equal(await who(), undefined, 'only the author gets to see who');
    await api.as(anna);
    assert.deepEqual(await who(), [ben]);
    assert.equal(await api.rpc('get_post_likes', { p_post: 'x' }), null);
    await api.as(ben);
    await like(false);
    assert.deepEqual(await seen(), [[0, false]]);
    await api.as(anna);
    assert.deepEqual(await who(), [], 'a like taken back is gone');
    await api.as(ben);
    await like(true);
    assert.deepEqual(await pushes(api), [], 'taking it back and liking again is not news');

    for (let i = 0; i < 6; i++) {
      await api.signUp({ handle: `fan${i}`, name: `Fan ${i}` });
      await like(true);
    }
    assert.equal((await pushes(api)).length, 4, 'five an hour, Ben’s included');
    await api.clock.advance(61 * MIN);
    await api.signUp({ handle: 'late', name: 'Late Fan' });
    await like(true);
    assert.equal((await pushes(api)).length, 1);

    await api.as(anna);
    assert.deepEqual(await seen(), [[8, false]]);
    await api.rpc('set_notify', { p_kind: 'likes', p_on: false });
    await api.signUp({ handle: 'quiet', name: 'Quiet Fan' });
    await like(true);
    assert.deepEqual(await pushes(api), [], 'likes are off for Anna');

    // blocking takes the like away and keeps it away
    await api.as(anna);
    await api.rpc('block_person', { p_person: ben });
    assert.deepEqual(await seen(), [[8, false]]);
    assert.equal((await who()).length, 8);
    assert.ok(!(await who()).includes(ben));
    await api.as(ben);
    assert.equal(await api.fails('like_post', { p_post: id, p_on: true }), 'no-such-post');

    // a post with likes can still be taken down
    await api.as(anna);
    await api.rpc('remove_post', { p_post: id });
    assert.deepEqual(await seen(), []);
  });
});

describe('comments on city posts', () => {
  test('comments and replies (one level), a count on the post, a buzz for the author and for whoever is replied to', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(anna);
    const id = await api.rpc('post_to_city', { p_track: track('t1', 'Big Thief', 'Not'), p_note: 'loud' });
    const other = await api.rpc('post_to_city', { p_track: track('t2'), p_note: 'quiet' });
    const talk = async () => (await api.rpc('get_post_talk', { p_post: id })).comments.map((c) => [c.body, c.replies.map((r) => r.body)]);
    const count = async () => (await api.rpc('get_city_feed', { p_scope: 'Toronto' })).posts.find((p) => p.id === String(id)).comments;
    await pushes(api);

    await api.as(ben);
    await api.rpc('talk_on_post', { p_post: id, p_body: '  this song  ', p_parent: null });
    assert.deepEqual(await pushes(api), [[TOKEN_A, 'Ben Ito commented on your post', 'this song', `/comments/${id}`]]);
    const got = await api.rpc('get_post_talk', { p_post: id });
    assert.deepEqual([got.post.note, got.post.mine, got.post.track.title], ['loud', false, 'Not']);
    const c = got.comments[0];

    await api.as(anna);
    await api.rpc('talk_on_post', { p_post: id, p_body: 'right?', p_parent: c.id });
    assert.deepEqual(await pushes(api), [[TOKEN_B, 'Anna Lee replied to you', 'right?', `/comments/${id}`]]);
    const reply = (await api.rpc('get_post_talk', { p_post: id })).comments[0].replies[0];
    await api.as(ben);
    await api.rpc('talk_on_post', { p_post: id, p_body: '@Anna yes', p_parent: reply.id });
    assert.deepEqual(await pushes(api), [], 'his own comment: nobody to tell');
    assert.deepEqual(await talk(), [['this song', ['right?', '@Anna yes']]], 'a reply to a reply goes under the same comment');
    assert.equal(await count(), 3);
    assert.equal(await api.fails('talk_on_post', { p_post: other, p_body: 'wrong place', p_parent: c.id }), 'comment-gone');
    assert.equal(await api.fails('talk_on_post', { p_post: 999, p_body: 'hi', p_parent: null }), 'no-such-post');

    // taking back your own reply
    await api.rpc('delete_talk', { p_id: (await api.rpc('get_post_talk', { p_post: id })).comments[0].replies[1].id });
    assert.deepEqual(await talk(), [['this song', ['right?']]]);

    // blocked: no comments either way, and the post is gone for them
    await api.as(anna);
    await api.rpc('block_person', { p_person: ben });

    assert.deepEqual((await api.rpc('get_post_talk', { p_post: id })).comments, []);
    await api.as(ben);
    assert.equal(await api.fails('get_post_talk', { p_post: id }), 'no-such-post');
    assert.equal(await api.fails('talk_on_post', { p_post: id, p_body: 'hi', p_parent: null }), 'no-such-post');

    // taking the post down takes its comments with it
    await api.as(anna);
    await api.rpc('remove_post', { p_post: id });
    assert.equal((await api.db.query('select count(*)::int as n from app.bracket_talk where post_id is not null')).rows[0].n, 0);
  });
});

describe('bracket notifications', () => {
  test('your nomination made it, how your pick did, and replies to you; on time, never a pile, and they can be turned off', async () => {
    const { api, anna, ben } = await twoPhones();
    const HOUR = 60 * MIN;
    const tick = () => api.db.query('select public.lastfm_due(10)'); // the once-a-minute schedule
    await api.db.exec(`select app.make_bracket_host('anna')`);
    const id = (await api.db.query(`select app.make_bracket('Test songs', 'song', to_timestamp(${(START + HOUR) / 1000}), 4, 1) as id`)).rows[0].id;
    await api.as(anna);
    for (const t of ['t1', 't2', 't3']) await api.rpc('nominate', { p_bracket: id, p_track: track(t) });
    await api.as(ben);
    await api.rpc('nominate', { p_bracket: id, p_track: track('t4') });

    // nominations close on the minute, with nobody in the app
    await api.clock.set(START + HOUR);
    await tick();
    assert.deepEqual((await pushes(api)).sort(), [
      [TOKEN_A, '3 of your nominations made the bracket', 'Test songs. Voting starts now.', '/bracket'],
      [TOKEN_B, 'Your nomination made the bracket', 'Test songs. Voting starts now.', '/bracket'],
    ]);

    // 1 v 4: Ben backs the 1 seed, Anna the 4
    const [m1, m2] = (await api.rpc('get_brackets')).current.matchups;
    await api.rpc('vote_bracket', { p_matchup: m1.id, p_pick: m1.a.id });
    await api.as(anna);
    await api.rpc('vote_bracket', { p_matchup: m1.id, p_pick: m1.b.id });
    await api.rpc('talk_on_matchup', { p_matchup: m1.id, p_body: 'the 4 seed is robbed', p_parent: null });
    const [c] = await api.rpc('get_matchup_talk', { p_matchup: m1.id });
    await api.rpc('talk_on_matchup', { p_matchup: m1.id, p_body: 'replying to myself', p_parent: c.id });
    await api.as(ben);
    await api.rpc('talk_on_matchup', { p_matchup: m1.id, p_body: 'it really isn’t', p_parent: c.id });
    await api.rpc('talk_on_matchup', { p_matchup: m1.id, p_body: 'and another thing', p_parent: c.id });
    assert.deepEqual(await pushes(api), [[TOKEN_A, 'Ben Ito replied to you', 'it really isn’t', '/bracket']], 'one buzz an hour per comment, never for your own');

    await api.clock.set(START + 2 * HOUR);
    await tick();
    assert.deepEqual((await pushes(api)).sort(), [
      [TOKEN_A, 'Your pick is out', 'Song t4 lost to Song t1. The next matchup is open.', '/bracket'],
      [TOKEN_B, 'Your pick went through', 'Song t1 beat Song t4. The next matchup is open.', '/bracket'],
    ]);

    // Ben turns them off: only Anna hears about the second matchup
    await api.rpc('set_notify', { p_kind: 'brackets', p_on: false });
    await api.rpc('vote_bracket', { p_matchup: m2.id, p_pick: m2.a.id });
    await api.as(anna);
    await api.rpc('vote_bracket', { p_matchup: m2.id, p_pick: m2.a.id });
    await api.clock.set(START + 3 * HOUR);
    await tick();
    assert.deepEqual((await pushes(api)).map((p) => [p[0], p[1]]), [[TOKEN_A, 'Your pick went through']]);

    // a final that only settles hours after it closed says nothing
    const final = (await api.rpc('get_brackets')).current.matchups[2];
    await api.rpc('vote_bracket', { p_matchup: final.id, p_pick: final.a.id });
    await api.clock.set(START + 8 * HOUR);
    await tick();
    assert.ok((await api.rpc('get_brackets')).current.champion);
    assert.deepEqual(await pushes(api), [], 'a quiet spell never ends in a pile of them');
  });
});

describe('reactions to messages', () => {
  test('one each, seen by both, told once, quiet when muted or blocked, and only in your own chats', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(anna);
    const chat = (await api.rpc('send_song', { p_to: ben, p_track: track('t1'), p_note: null })).id;
    await api.as(ben);
    await api.rpc('answer_song', { p_request: chat, p_accept: true });
    await api.rpc('send_message', { p_chat: chat, p_body: 'this one rules' });
    await api.clock.advance(MIN);
    await api.rpc('send_message', { p_chat: chat, p_body: 'so does this' });
    const messages = async () => (await api.rpc('get_chat', { p_chat: chat })).messages;
    const on = async () => (await messages()).map((m) => m.reactions.map((r) => [r.fromId, r.emoji]));
    const [one, two] = (await messages()).map((m) => m.id);
    const react = (id, e) => api.rpc('react_to_message', { p_message: id, p_emoji: e });
    await api.as(anna);
    await api.rpc('mark_chat_read', { p_chat: chat });
    await api.as(ben);
    await api.rpc('mark_chat_read', { p_chat: chat });
    await pushes(api);

    await api.as(anna);
    await react(one, '🔥');
    assert.deepEqual(await pushes(api), [[TOKEN_B, 'Anna Lee', 'Reacted 🔥 to “this one rules”', `/chat/${chat}`]]);
    await react(one, '❤️');
    await react(one, null);
    assert.deepEqual(await on(), [[], []]);
    await react(one, '😂');
    await react(two, '👍');
    assert.deepEqual(await pushes(api), [], 'changing your mind is not news, and a burst buzzes once');
    await api.as(ben);
    await react(one, '👍');
    assert.deepEqual(await pushes(api), [], 'reacting to your own message tells nobody');
    assert.deepEqual(await on(), [[[anna, '😂'], [ben, '👍']], [[anna, '👍']]]);
    assert.equal((await api.rpc('get_inbox')).chats[0].unread, 0, 'a reaction is not an unread message');

    await api.as(anna);
    for (const e of ['🥹', '🇨🇦', '❤️‍🔥', '👍🏽', '🤷🏾‍♀️', '1️⃣', '☀️', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '❤️']) assert.equal(await api.fails('react_to_message', { p_message: one, p_emoji: e }), null, e);
    for (const e of ['a word', '', 'a', '1', '🔥🔥', '🔥 ', '👍!', 'ok🔥', '🇨', '日', '\u200d']) assert.equal(await api.fails('react_to_message', { p_message: one, p_emoji: e }), 'bad-emoji', e);
    await api.signUp({ handle: 'nosy' });
    assert.equal(await api.fails('react_to_message', { p_message: one, p_emoji: '👍' }), 'no-such-message');
    assert.equal(await api.fails('react_to_message', { p_message: '999', p_emoji: '👍' }), 'no-such-message');

    // muted, then blocked: nothing buzzes
    const more = async (body) => {
      await api.as(ben);
      await api.clock.advance(2 * MIN);
      await api.rpc('send_message', { p_chat: chat, p_body: body });
      const id = (await messages()).at(-1).id;
      await api.as(anna);
      await pushes(api);
      return id;
    };
    await api.as(ben);
    await api.rpc('set_chat_muted', { p_chat: chat, p_on: true });
    await react(await more('three'), '🔥');
    assert.deepEqual(await pushes(api), []);
    await api.as(ben);
    await api.rpc('set_chat_muted', { p_chat: chat, p_on: false });
    const four = await more('four');
    await api.as(ben);
    await api.rpc('block_person', { p_person: anna });
    assert.equal(await api.fails('react_to_message', { p_message: four, p_emoji: '👍' }), 'no-such-message');
    await api.as(anna);
    await react(four, '🔥');
    assert.deepEqual(await pushes(api), []);

    // unsending and deleting a chat still work with reactions on them
    await api.as(ben);
    await api.rpc('unblock_person', { p_person: anna });
    await api.rpc('unsend_message', { p_message: one });
    assert.equal((await messages()).length, 3);
    await api.rpc('delete_chat', { p_chat: chat });
    assert.equal(await api.fails('react_to_message', { p_message: two, p_emoji: '👍' }), 'no-such-message');
    await api.as(anna);
    await api.rpc('delete_chat', { p_chat: chat });
    assert.equal((await api.db.query('select count(*)::int as n from app.message_reactions')).rows[0].n, 0);
  });
});

describe('replying to a message', () => {
  test('points at a message in the same chat, and outlives it', async () => {
    const { api, anna, ben } = await twoPhones();
    const carl = await api.signUp({ handle: 'carl' });
    const open = async (to) => {
      await api.as(anna);
      const { id } = await api.rpc('send_song', { p_to: to, p_track: track('t1'), p_note: null });
      await api.as(to);
      await api.rpc('answer_song', { p_request: id, p_accept: true });
      await api.as(anna);
      return id;
    };
    const chat = await open(ben);
    const other = await open(carl);
    const say = (c, body, to) => api.rpc('send_message', { p_chat: c, p_body: body, ...(to ? { p_reply_to: to } : {}) });
    const messages = async (c) => (await api.rpc('get_chat', { p_chat: c })).messages;
    await say(chat, 'first');
    const [{ id }] = await messages(chat);
    await api.clock.advance(MIN);
    await api.as(ben);
    await say(chat, 'answering that', id);
    await say(chat, 'nonsense', 'x');
    assert.deepEqual((await messages(chat)).map((m) => [m.body, m.replyTo]), [['first', null], ['answering that', id], ['nonsense', null]]);
    await api.as(anna);
    await say(other, 'from another chat', id);
    assert.equal((await messages(other))[0].replyTo, null);
    await api.rpc('unsend_message', { p_message: id });
    assert.deepEqual((await messages(chat)).map((m) => [m.body, m.replyTo]), [['answering that', null], ['nonsense', null]]);
  });
});

describe('sending the same message again', () => {
  test('keeps one copy and buzzes once, while the same words sent as another message are kept', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(anna);
    const { id: chat } = await api.rpc('send_song', { p_to: ben, p_track: track('t1'), p_note: null });
    await api.as(ben);
    await api.rpc('answer_song', { p_request: chat, p_accept: true });
    const sent = async () => (await api.db.query('select count(*)::int as n from net.sent')).rows[0].n;
    const messages = async () => (await api.rpc('get_chat', { p_chat: chat })).messages.map((m) => [m.body, m.clientId]);
    const before = await sent();
    await api.rpc('send_message', { p_chat: chat, p_body: 'yeah', p_id: 'k1' });
    const buzzed = await sent();
    assert.ok(buzzed > before);
    await api.rpc('send_message', { p_chat: chat, p_body: 'yeah', p_id: 'k1' });
    assert.equal(await sent(), buzzed);
    await api.rpc('send_message', { p_chat: chat, p_body: 'yeah', p_id: 'k2' });
    await api.rpc('send_message', { p_chat: chat, p_body: 'from an older app' });
    await api.rpc('send_message', { p_chat: chat, p_body: 'from an older app' });
    assert.equal(await api.fails('send_message', { p_chat: chat, p_body: 'x', p_id: 'k'.repeat(65) }), 'bad-id');
    const old = ['from an older app', null];
    assert.deepEqual(await messages(), [['yeah', 'k1'], ['yeah', 'k2'], old, old]);
    await api.as(anna); // ids are per person, and only yours are shown to you
    await api.rpc('send_message', { p_chat: chat, p_body: 'me too', p_id: 'k1' });
    assert.deepEqual(await messages(), [['yeah', null], ['yeah', null], old, old, ['me too', 'k1']]);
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

  test('a jam tells the people in it who are not looking about every message; after three in a row, quietly', async () => {
    const { api, anna, ben } = await twoPhones();
    const sounds = async () => {
      const rows = (await api.db.query("select body from net.sent where url = 'https://exp.host/--/api/v2/push/send'")).rows;
      await api.db.exec('delete from net.sent');
      return rows.flatMap((r) => r.body.map((m) => `${m.to} ${m.body} ${m.sound ?? 'quiet'}`));
    };
    await api.as(anna);
    const id = await api.rpc('start_jam', { p_name: 'shoegaze hours', p_link: 'https://spotify.link/AbCdEf1234' });
    await api.as(ben);
    await api.rpc('get_jam', { p_jam: id });
    await api.as(anna);
    await api.rpc('say_in_jam', { p_jam: id, p_body: 'ben is right here' });
    assert.deepEqual(await pushes(api), []); // he's on the screen: nothing, and nothing for the one talking

    await api.clock.advance(MIN);
    for (const said of ['one', 'two', 'three', 'four']) await api.rpc('say_in_jam', { p_jam: id, p_body: said });
    assert.deepEqual(await sounds(), [`${TOKEN_B} Anna Lee: one default`, `${TOKEN_B} Anna Lee: two default`, `${TOKEN_B} Anna Lee: three default`, `${TOKEN_B} Anna Lee: four quiet`]);
    const [[, title, , url]] = (await api.rpc('say_in_jam', { p_jam: id, p_body: 'five' }), await pushes(api));
    assert.deepEqual([title, url], ['shoegaze hours', `/jam/${id}`]);

    // five quiet minutes: it buzzes again
    await api.clock.advance(5 * MIN);
    await api.rpc('say_in_jam', { p_jam: id, p_body: 'hello?' });
    assert.deepEqual(await sounds(), [`${TOKEN_B} Anna Lee: hello? default`]);

    await api.as(ben);
    await api.rpc('set_notify', { p_kind: 'jams', p_on: false });
    await api.as(anna);
    await api.rpc('say_in_jam', { p_jam: id, p_body: 'off' });
    assert.deepEqual(await pushes(api), []);

    await api.as(ben);
    await api.rpc('set_notify', { p_kind: 'jams', p_on: true });
    await api.rpc('leave_jam', { p_jam: id });
    await api.as(anna);
    await api.rpc('say_in_jam', { p_jam: id, p_body: 'gone?' });
    assert.deepEqual(await pushes(api), []);
  });
});

describe('tapes', () => {
  test('the author hears about a like and a reply, and whoever is replied to hears too', async () => {
    const { api, anna, ben } = await twoPhones();
    await api.as(anna);
    const id = await api.rpc('post_tape', {
      p_title: 'walking home', p_note: '', p_link: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M', p_cover: null,
    });
    const ask = await api.rpc('post_tape', { p_title: 'breakup songs', p_note: '', p_link: null, p_cover: null });
    await pushes(api);

    await api.as(ben);
    const talk = (tape, body, parent = null, song = null) => api.rpc('talk_on_tape', { p_tape: tape, p_body: body, p_parent: parent, p_track: song });
    await api.rpc('like_tape', { p_tape: id, p_on: true });
    await talk(id, '', null, track('r', 'Portishead', 'Roads'));
    await talk(id, 'one more'); // within the hour: no second buzz
    await talk(ask, 'on it');
    assert.deepEqual(await pushes(api), [
      [TOKEN_A, 'Ben Ito liked your tape', 'walking home', `/tape/${id}`],
      [TOKEN_A, 'Ben Ito replied to your tape', 'Roads by Portishead', `/tape/${id}`],
      [TOKEN_A, 'Ben Ito answered you', 'on it', `/tape/${ask}`],
    ]);

    await api.as(anna);
    const [c] = (await api.rpc('get_tape', { p_tape: id })).comments;
    await talk(id, 'good one', c.id);
    assert.deepEqual(await pushes(api), [[TOKEN_B, 'Anna Lee replied to you', 'good one', `/tape/${id}`]]);

    await api.rpc('set_notify', { p_kind: 'likes', p_on: false });
    await api.clock.advance(61 * MIN);
    await api.as(ben);
    await talk(id, 'hello?');
    assert.deepEqual(await pushes(api), []);
  });
});
