// Taste twins: who comes up as whose, for how long, and what's kept back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, START } from './harness.mjs';

const DAY = 86_400_000;
const fill = (tag, n) => Array.from({ length: n }, (_, i) => `${tag} ${i}`);
/** Twenty artists, the first `n` of them the same for everybody. */
const list = (who, n) => [...fill('Shared', n), ...fill(who, 20 - n)];

/** People by handle, with `n` artists in common with everyone else this month and `ever` all-time. */
async function crowd(people) {
  const api = await freshDb({ seed: false });
  const ids = {};
  for (const [handle, n, { ever = 0, homeCity } = {}] of people) {
    const id = (ids[handle] = await api.signUp({ handle, homeCity }));
    await api.rpc('set_lastfm', { p_user: `${handle}fm` });
    await api.rpc('lastfm_set_top', { p_id: id, p_artists: fill(`${handle} year`, 20), p_all: list(`${handle} ever`, ever), p_month: list(handle, n) });
  }
  const twin = async (who, kind = 'week') => {
    await api.as(ids[who]);
    return api.rpc('get_twin', { p_kind: kind });
  };
  const name = (t) => Object.keys(ids).find((h) => ids[h] === t?.twin?.person.id) ?? t.state;
  return { api, ids, twin, name };
}

test('the closest is yours till Monday, then somebody else for a month', async () => {
  const { api, ids, twin, name } = await crowd([['me', 20], ['close', 16], ['next', 10], ['far', 2]]);
  const first = await twin('me');
  assert.equal(name(first), 'close');
  assert.deepEqual([first.twin.percent, first.twin.monthly, first.twin.shared], [95, true, ['Shared 0', 'Shared 1', 'Shared 2']]);
  assert.deepEqual(first.twin.link, { kind: 'none' });

  await api.rpc('lastfm_set_top', { p_id: ids.next, p_artists: fill('x', 20), p_month: list('next', 20) });
  assert.equal(name(await twin('me')), 'close', 'someone closer turns up: no second go');
  // the tests start on a Thursday: Sunday night is the same week, Monday morning isn't
  await api.clock.set(Date.UTC(2026, 10, 16, 4, 59));
  assert.equal(name(await twin('me')), 'close');
  await api.clock.set(Date.UTC(2026, 10, 16, 5, 1));
  assert.equal(name(await twin('me')), 'next', 'midnight in Toronto');
  await api.clock.advance(7 * DAY);
  assert.equal(name(await twin('me')), 'none', 'both were lately, and the last one’s nothing like you');
  await api.clock.advance(28 * DAY);
  assert.notEqual(name(await twin('me')), 'none');
});

test('for life goes by all-time artists, and only ends if one of you goes', async () => {
  const { api, ids, twin, name } = await crowd([['me', 20], ['now', 20], ['old', 0, { ever: 15 }], ['older', 0, { ever: 10 }]]);
  await api.as(ids.me);
  assert.equal(name(await twin('me', 'life')), 'none', 'your own all-time list shares nothing');
  await api.rpc('lastfm_set_top', { p_id: ids.me, p_artists: fill('y', 20), p_all: list('me ever', 20) });
  assert.equal(name(await twin('me', 'life')), 'old');
  await api.clock.advance(200 * DAY);
  assert.equal(name(await twin('me', 'life')), 'old');
  await api.as(ids.old);
  await api.rpc('block_person', { p_person: ids.me });
  assert.equal(name(await twin('me', 'life')), 'older');
  await api.db.query('delete from app.profiles where id = $1', [ids.older]);
  assert.equal(name(await twin('me', 'life')), 'none', 'never someone who blocked you');
});

test('the one for life is checked once a month, and only changes for somebody closer', async () => {
  const { api, ids, twin, name } = await crowd([['me', 0, { ever: 20 }], ['old', 0, { ever: 12 }], ['late', 0], ['later', 0]]);
  // everybody's been opening earshot
  await api.db.exec('insert into auth.sessions (user_id, updated_at) select auth_id, \'2100-01-01\' from app.profiles where auth_id is not null');
  const joins = (who, n) => api.rpc('lastfm_set_top', { p_id: ids[who], p_artists: fill('z', 20), p_all: list(who, n) });
  assert.equal(name(await twin('me', 'life')), 'old');
  await joins('late', 10);
  await api.clock.advance(31 * DAY);
  assert.equal(name(await twin('me', 'life')), 'old', 'someone new, but not closer');
  await joins('later', 16);
  await api.clock.advance(20 * DAY);
  assert.equal(name(await twin('me', 'life')), 'old', 'not a month since the last check');
  await api.clock.advance(11 * DAY);
  const now = await twin('me', 'life');
  assert.deepEqual([name(now), now.twin.percent], ['later', 95]);
  await api.as(ids.me);
  await api.rpc('set_lastfm', { p_user: null });
  await api.clock.advance(31 * DAY);
  assert.equal(name(await twin('me', 'life')), 'later', 'nothing to compare any more: the one you had');
});

test('someone who’s been around this month comes before a closer match who hasn’t', async () => {
  const { api, ids, twin, name } = await crowd([['me', 20], ['away', 18], ['here', 12]]);
  const lastUsed = (who, at) => api.db.query('insert into auth.sessions (user_id, updated_at) select auth_id, to_timestamp($2) from app.profiles where id = $1', [ids[who], at / 1000]);
  await lastUsed('away', START - 31 * DAY);
  await lastUsed('here', START - 29 * DAY);
  assert.equal(name(await twin('me')), 'here');
});

test('someone in hiding is still your twin, but nothing says who', async () => {
  const { api, ids, twin, name } = await crowd([['me', 20], ['bob', 18], ['open', 12], ['shy', 11]]);
  await api.as(ids.shy);
  await api.rpc('set_twinnable', { p_on: false });
  await api.as(ids.bob);
  await api.rpc('set_twinnable', { p_on: false });
  assert.equal((await api.rpc('get_session')).twinnable, false);
  assert.deepEqual(await twin('bob'), { state: 'off' }, 'no looking from in there');

  const got = await twin('me');
  assert.deepEqual([got.state, got.percent, got.place], ['hidden', 98, { city: null, country: 'CA' }], 'four people in Toronto isn’t enough to say Toronto');
  assert.equal(got.around.person.id, ids.open);
  assert.ok(!JSON.stringify(got).includes(ids.bob) && !JSON.stringify(got).includes('bob'));

  await api.db.exec(`insert into app.profiles (id, handle, name, home_city) select 'c' || i, 'extra' || i, 'X', 'Ottawa, Ontario' from generate_series(1, 16) i`);
  assert.deepEqual((await twin('me')).place, { city: null, country: 'CA' });
  await api.db.exec(`insert into app.profiles (id, handle, name, home_city) select 't' || i, 'more' || i, 'X', 'Toronto' from generate_series(1, 16) i`);
  assert.deepEqual((await twin('me')).place, { city: 'Toronto', country: 'CA' });

  await api.as(ids.open);
  await api.rpc('set_twinnable', { p_on: false });
  assert.equal((await twin('me')).around, null, 'the stand-in went into hiding too');
  await api.as(ids.bob);
  await api.rpc('set_twinnable', { p_on: true });
  assert.equal(name(await twin('me')), 'bob', 'out of hiding');
  await api.rpc('block_person', { p_person: ids.bob });
  assert.deepEqual(await twin('me'), { state: 'gone' }, 'a block isn’t a way to a second go');
});

test('nobody’s the weekly twin of more than five people', async () => {
  const { api, twin, name } = await crowd([['star', 20], ...fill('fan', 6).map((h) => [h.replace(' ', ''), 14])]);
  // the fans have 14 in common with each other too, so only the star's 14 of 20 can be told apart by who's first
  await api.db.exec("update app.twin_tastes set lately = array(select 'fan ' || user_id || i from generate_series(1, 14) i) || lately[1:6] where user_id <> (select id from app.profiles where handle = 'star')");
  await api.db.exec("update app.profiles set lastfm_month = (select lately from app.twin_tastes t where t.user_id = id) where handle <> 'star'");
  await api.db.exec("update app.twin_tastes set lately = lately[1:12] where user_id = (select id from app.profiles where handle = 'star')");
  const got = [];
  for (let i = 0; i < 6; i++) got.push(name(await twin(`fan${i}`)));
  assert.equal(got.filter((n) => n === 'star').length, 5, got.join());
});

test('too little to go on, bad kinds, and unlinking Last.fm', async () => {
  const { api, ids, twin } = await crowd([['me', 20], ['other', 20]]);
  const bare = await api.signUp({ handle: 'bare' });
  assert.deepEqual(await api.rpc('get_twin', { p_kind: 'week' }), { state: 'thin', linked: false });
  assert.equal(await api.fails('get_twin', { p_kind: 'year' }), 'bad-kind');
  await api.as(ids.other);
  await api.rpc('set_lastfm', { p_user: null });
  assert.equal((await api.db.query('select 1 from app.twin_tastes where user_id = $1', [ids.other])).rows.length, 0, 'gone from the comparison');
  assert.deepEqual(await twin('me'), { state: 'none' });
  await api.db.exec('delete from app.twin_tastes');
  await api.rpc('lastfm_due', { p_limit: 1 });
  assert.deepEqual((await api.db.query('select user_id from app.twin_tastes order by 1')).rows.map((r) => r.user_id), [ids.me, ids.other, bare].sort());
});
