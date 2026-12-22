// Hopping rooms: which rooms come up for whom.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, track } from './harness.mjs';

const decorate = async (api, id, songs, theme = {}) => {
  const { room } = await api.rpc('get_room', { p_person: id });
  const sections = room.sections.map((s) => (s.kind === 'wall' ? { ...s, trackIds: songs.map((t) => t.id) } : s));
  await api.rpc('save_room', { p_room: { ...room, theme: { ...room.theme, ...theme }, sections }, p_tracks: songs });
};
const songs = (n, who) => Array.from({ length: n }, (_, i) => track(`${who}-${i}`, `${who} artist ${i}`));

test('only decorated rooms come up, never yours, a blocked person’s, one you’ve seen, or one left out', async () => {
  const api = await freshDb();
  const ids = {};
  for (const [handle, n, theme] of [['full', 3], ['painted', 1, { paper: '#000000' }], ['sparse', 2], ['bare', 0, { paper: '#000000' }], ['shy', 3], ['foe', 3], ['me', 5]]) {
    ids[handle] = await api.signUp({ handle });
    await decorate(api, ids[handle], songs(n, handle), theme);
  }
  const hops = async (seen = []) => (await api.rpc('get_room_hops', { p_seen: seen })).sort();
  assert.deepEqual(await hops(), [ids.full, ids.painted, ids.shy, ids.foe].sort());

  await api.as(ids.shy);
  assert.equal((await api.rpc('get_session')).hoppable, true, 'in until you say otherwise');
  await api.rpc('set_hoppable', { p_on: false });
  assert.equal((await api.rpc('get_session')).hoppable, false);
  await api.as(ids.foe);
  await api.rpc('block_person', { p_person: ids.me });

  await api.as(ids.me);
  assert.deepEqual(await hops(), [ids.full, ids.painted].sort());
  assert.deepEqual(await hops([ids.full]), [ids.painted]);
  assert.deepEqual(await hops([ids.full, ids.painted]), []);
  assert.ok(await api.rpc('get_room', { p_person: ids.shy }), 'left out of hopping, but still there to visit');
});

test('someone with your taste is always in the first lot, and it’s at most twelve', async () => {
  const api = await freshDb({ seed: false });
  const mine = songs(5, 'shared');
  for (let i = 0; i < 20; i++) await decorate(api, await api.signUp({ handle: `other${i}` }), i ? songs(3, `other${i}`) : mine);
  const twin = (await api.db.query("select id from app.profiles where handle = 'other0'")).rows[0].id;
  await decorate(api, await api.signUp({ handle: 'me' }), mine);
  const first = await api.rpc('get_room_hops', { p_seen: [] });
  assert.ok(first.includes(twin));
  assert.ok(first.length <= 12 && new Set(first).size === first.length);
});
