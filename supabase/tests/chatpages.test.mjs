// Loading a chat a page at a time.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, track } from './harness.mjs';

/** Anna and Ben with `n` messages between them, a second apart, called m1, m2 and so on. Anna's looking. */
async function longChat(n) {
  const api = await freshDb({ seed: false });
  const anna = await api.signUp({ handle: 'anna' });
  const ben = await api.signUp({ handle: 'ben' });
  await api.as(anna);
  const { id: chat } = await api.rpc('send_song', { p_to: ben, p_track: track('s1'), p_note: 'hello' });
  await api.as(ben);
  await api.rpc('answer_song', { p_request: chat, p_accept: true });
  const at = Number((await api.db.query('select app.now_ms() as t')).rows[0].t);
  const { rows } = await api.db.query(
    "insert into app.messages (request_id, from_id, body, created_at) select $1::bigint, case when i % 2 = 0 then $2 else $3 end, 'm' || i, $4::bigint + i * 1000 from generate_series(1, $5::int) i returning id, body, created_at",
    [chat, anna, ben, at, n],
  );
  await api.clock.advance((n + 61) * 1000); // clear of the limit on messages a minute
  await api.as(anna);
  const page = async (older, since) => {
    const c = await api.rpc('get_chat', { p_chat: chat, p_older: older, p_since: since ?? null });
    const m = c.messages;
    return { n: m.length, first: m[0]?.body, last: m.at(-1)?.body, earlier: c.earlier, since: m[0]?.sentAt, messages: m };
  };
  const brief = ({ n: count, first, last, earlier }) => [count, first, last, earlier];
  return { api, anna, ben, chat, page, brief, ids: Object.fromEntries(rows.map((r) => [r.body, String(r.id)])) };
}

describe('a long chat', () => {
  test('opens with the newest, and older ones come as you ask, down to the first', async () => {
    const { api, chat, page, brief } = await longChat(120);
    const open = await page(50);
    assert.deepEqual(brief(open), [50, 'm71', 'm120', true]);
    const more = await page(50, open.since);
    assert.deepEqual(brief(more), [100, 'm21', 'm120', true]);
    assert.deepEqual(brief(await page(100, more.since)), [120, 'm1', 'm120', false]);
    assert.deepEqual(brief(await page(120)), [120, 'm1', 'm120', false], 'exactly all of it: nothing earlier');

    const old = await api.rpc('get_chat', { p_chat: chat });
    assert.deepEqual([old.messages.length, old.earlier], [120, false], 'apps from before this get it all');
  });

  test('asking again keeps your place: new ones push nothing out, and an unsent oldest leaves the rest', async () => {
    const { api, anna, ben, chat, page, brief, ids } = await longChat(80);
    const { since } = await page(50);
    await api.as(ben);
    await api.rpc('send_message', { p_chat: chat, p_body: 'new' });
    await api.rpc('unsend_message', { p_message: ids.m31 });
    await api.as(anna);
    await api.rpc('react_to_message', { p_message: ids.m33, p_emoji: '🔥' });
    const again = await page(0, since);
    assert.deepEqual(brief(again), [50, 'm32', 'new', true]);
    assert.equal(again.messages.find((m) => m.id === ids.m33).reactions[0].emoji, '🔥');
  });

  test('two sent in the same instant are never split between pages', async () => {
    const { api, page, brief } = await longChat(10);
    await api.db.exec("update app.messages set created_at = (select created_at from app.messages where body = 'm5') where body = 'm6'");
    const open = await page(5);
    assert.deepEqual(brief(open), [6, 'm5', 'm10', true]);
    assert.deepEqual(brief(await page(50, open.since)), [10, 'm1', 'm10', false]);
  });

  test('a reply brings what it answers, unless that was unsent or is from before you deleted the chat', async () => {
    const { api, anna, ben, chat, page, ids } = await longChat(60);
    const reply = async (body, to) => api.rpc('send_message', { p_chat: chat, p_body: body, p_reply_to: to });
    const quoted = async (body) => (await page(5)).messages.find((m) => m.body === body).quoted;
    await reply('far back', ids.m2);
    assert.deepEqual([(await quoted('far back')).body, (await quoted('far back')).fromId], ['m2', anna]);
    await reply('close by', ids.m60);
    assert.equal(await quoted('close by'), null, 'already on screen');

    await api.rpc('unsend_message', { p_message: ids.m2 });
    assert.equal(await quoted('far back'), null);

    await api.rpc('delete_chat', { p_chat: chat });
    assert.deepEqual([(await page(50)).n, (await page(50)).earlier], [0, false]);
    assert.deepEqual([(await page(50, 1)).n, (await page(50, 1)).earlier], [0, false], 'however far back you ask');
    await api.clock.advance(1000);
    await api.as(ben);
    await reply('remember this?', ids.m3);
    await api.as(anna);
    assert.equal(await quoted('remember this?'), null);
    assert.deepEqual([(await page(50)).n, (await page(50)).earlier], [1, false]);
  });

  test('is still only for the two in it', async () => {
    const { api, chat } = await longChat(3);
    await api.signUp({ handle: 'cat' });
    assert.equal(await api.rpc('get_chat', { p_chat: chat, p_older: 50 }), null);
    await api.as(null);
    assert.equal(await api.rpc('get_chat', { p_chat: chat, p_older: 50 }), null);
  });
});
