// Friends: both have to agree, a no is silent, and friends only ever see what was played while sharing.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, MIN, track } from './harness.mjs';

const PG_NET = `
  create schema if not exists net;
  create table net.sent (body jsonb);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000)
    returns bigint language plpgsql as $$ begin insert into net.sent values (body); return 1; end $$;
`;

async function two() {
  const api = await freshDb({ seed: false });
  await api.db.exec(PG_NET);
  const anna = await api.signUp({ handle: 'anna', name: 'Anna Lee' });
  await api.rpc('register_push_token', { p_token: 'ExponentPushToken[anna]' });
  const ben = await api.signUp({ handle: 'ben', name: 'Ben Ito' });
  await api.rpc('register_push_token', { p_token: 'ExponentPushToken[ben]' });
  const call = async (who, fn, args) => (await api.as(who), api.rpc(fn, args));
  return {
    api, anna, ben, call,
    ask: (a, b) => call(a, 'ask_friend', { p_person: b }),
    end: (a, b) => call(a, 'end_friend', { p_person: b }),
    stands: (a, b) => call(a, 'get_friendship', { p_person: b }),
    asks: async (a) => (await call(a, 'get_friend_asks')).map((p) => p.id),
    friends: (a) => call(a, 'get_friends'),
    async pushes() {
      const rows = (await api.db.query('select body from net.sent')).rows;
      await api.db.exec('delete from net.sent');
      return rows.flatMap((r) => r.body.map((m) => `${m.to} ${m.title}`));
    },
  };
}
const onAir = async (t, who) => {
  await t.call(who, 'set_area', { p_area: 'to-downtown', p_source: 'gps' });
  await t.api.rpc('set_sharing', { p_on: true });
};
const play = (t, who, song) => t.call(who, 'set_now_playing', { p_track: song, p_note: null });

describe('asking', () => {
  test('a yes makes you friends both ways, and the one who asked hears it', async () => {
    const t = await two();
    assert.equal(await t.ask(t.anna, t.ben), 'sent');
    assert.deepEqual([await t.stands(t.anna, t.ben), await t.stands(t.ben, t.anna)], ['sent', 'asked']);
    assert.deepEqual(await t.asks(t.ben), [t.anna]);
    assert.deepEqual(await t.friends(t.ben), [], 'not before the yes');
    await t.call(t.ben, 'answer_friend', { p_person: t.anna, p_yes: true });
    assert.deepEqual([await t.stands(t.anna, t.ben), await t.stands(t.ben, t.anna)], ['friends', 'friends']);
    assert.deepEqual([(await t.friends(t.anna))[0].person.id, (await t.friends(t.ben))[0].person.id], [t.ben, t.anna]);
    assert.deepEqual(await t.asks(t.ben), []);
    assert.deepEqual(await t.pushes(), ['ExponentPushToken[ben] Anna Lee wants to be friends', 'ExponentPushToken[anna] Ben Ito said yes']);
  });

  test('a no is silent, and asking again never reaches them twice', async () => {
    const t = await two();
    await t.ask(t.anna, t.ben);
    await t.pushes();
    await t.api.notices();
    await t.call(t.ben, 'answer_friend', { p_person: t.anna, p_yes: false });
    assert.deepEqual(await t.api.notices(), [`person:${t.ben} inbox`], 'the asker hears nothing at all');
    assert.equal(await t.stands(t.anna, t.ben), 'sent');
    assert.equal(await t.stands(t.ben, t.anna), 'none');
    await t.end(t.anna, t.ben);
    assert.equal(await t.stands(t.anna, t.ben), 'none', 'taken back');
    assert.equal(await t.ask(t.anna, t.ben), 'sent');
    assert.deepEqual([await t.asks(t.ben), await t.pushes()], [[], []]);
    // the one who said no can change their mind
    assert.equal(await t.ask(t.ben, t.anna), 'friends');
  });

  test('taking it back and asking again brings it back without a second buzz', async () => {
    const t = await two();
    await t.ask(t.anna, t.ben);
    await t.end(t.anna, t.ben);
    assert.deepEqual(await t.asks(t.ben), []);
    await t.api.as(t.ben);
    assert.equal(await t.api.fails('answer_friend', { p_person: t.anna, p_yes: true }), 'not-waiting');
    await t.ask(t.anna, t.ben);
    assert.deepEqual(await t.asks(t.ben), [t.anna]);
    assert.equal((await t.pushes()).length, 1);
  });

  test('both asking is a yes; nobody can say yes to their own', async () => {
    const t = await two();
    await t.ask(t.anna, t.ben);
    assert.equal(await t.api.fails('answer_friend', { p_person: t.ben, p_yes: true }), 'not-waiting');
    await t.pushes();
    assert.equal(await t.ask(t.ben, t.anna), 'friends');
    assert.deepEqual(await t.pushes(), ['ExponentPushToken[anna] Ben Ito said yes'], 'asking back is a yes too');
    assert.equal(await t.api.fails('ask_friend', { p_person: t.ben }), 'self');
    assert.equal(await t.api.fails('ask_friend', { p_person: 'nobody' }), 'unknown-person');
  });

  test('stopping being friends is quiet, and they can’t buzz you about it', async () => {
    const t = await two();
    await t.ask(t.anna, t.ben);
    await t.ask(t.ben, t.anna);
    await t.end(t.anna, t.ben);
    assert.deepEqual([await t.friends(t.anna), await t.friends(t.ben)], [[], []]);
    await t.pushes();
    assert.equal(await t.ask(t.ben, t.anna), 'sent');
    assert.deepEqual([await t.asks(t.anna), await t.pushes()], [[], []]);
    await t.end(t.ben, t.anna);
    await t.api.clock.advance(180 * MIN);
    assert.equal(await t.ask(t.anna, t.ben), 'sent', 'the one who left asks afresh');
    assert.deepEqual([await t.asks(t.ben), await t.pushes()], [[t.anna], ['ExponentPushToken[ben] Anna Lee wants to be friends']]);
  });

  test('blocking ends it and stops more asking', async () => {
    const t = await two();
    await t.ask(t.anna, t.ben);
    await t.ask(t.ben, t.anna);
    await t.call(t.ben, 'block_person', { p_person: t.anna });
    assert.deepEqual([await t.friends(t.anna), await t.stands(t.anna, t.ben)], [[], 'none']);
    await t.api.as(t.anna);
    assert.equal(await t.api.fails('ask_friend', { p_person: t.ben }), 'unknown-person');
    await t.call(t.ben, 'unblock_person', { p_person: t.anna });
    assert.equal(await t.stands(t.ben, t.anna), 'none', 'unblocking doesn’t bring it back');
  });

  test('a popular person hears about the first, then everyone since in one go, at most every three hours', async () => {
    const t = await two();
    const crowd = async (n) => {
      for (let i = 0; i < n; i++) {
        await t.api.clock.advance(1000);
        await t.ask(await t.api.signUp(), t.ben);
      }
    };
    await t.ask(t.anna, t.ben);
    await crowd(5);
    assert.deepEqual(await t.pushes(), ['ExponentPushToken[ben] Anna Lee wants to be friends']);
    await t.api.clock.advance(180 * MIN);
    await crowd(3);
    assert.deepEqual(await t.pushes(), ['ExponentPushToken[ben] 6 people want to be friends'], 'five that waited, and the one that set it off');
    assert.equal((await t.asks(t.ben)).length, 9, 'all of them are in the inbox');
  });

  test('twenty a day, and the notification can be turned off', async () => {
    const t = await two();
    await t.call(t.ben, 'set_notify', { p_kind: 'friends', p_on: false });
    assert.equal((await t.api.rpc('get_session')).notify.friends, false);
    await t.ask(t.anna, t.ben);
    assert.deepEqual(await t.pushes(), []);
    for (let i = 0; i < 19; i++) await t.ask(t.anna, await t.api.signUp());
    const last = await t.api.signUp();
    await t.api.as(t.anna);
    assert.equal(await t.api.fails('ask_friend', { p_person: last }), 'too-many');
    await t.api.clock.advance(24 * 60 * MIN + 1);
    assert.equal(await t.ask(t.anna, last), 'sent');
  });
});

describe('what friends see', () => {
  const friendly = async () => {
    const t = await two();
    await t.ask(t.anna, t.ben);
    await t.ask(t.ben, t.anna);
    return { ...t, song: async () => (await t.friends(t.anna))[0].song };
  };

  test('what’s on while sharing, then the last one; never off-air songs, never a place', async () => {
    const t = await friendly();
    assert.equal(await t.song(), null);
    await play(t, t.ben, track('private'));
    assert.equal(await t.song(), null, 'off air');
    await onAir(t, t.ben);
    await play(t, t.ben, track('t1'));
    const on = await t.song();
    assert.deepEqual([on.track.id, on.status, on.minutesAgo], ['t1', 'playing', 0]);
    assert.ok(!JSON.stringify(await t.friends(t.anna)).includes('downtown'));

    await t.call(t.ben, 'set_sharing', { p_on: false });
    await t.api.clock.advance(30 * MIN);
    await play(t, t.ben, track('private2'));
    const off = await t.song();
    assert.deepEqual([off.track.id, off.status, off.minutesAgo], ['t1', 'played', 30]);
  });

  test('hiding recently played hides the last song too, but not what’s on air now', async () => {
    const t = await friendly();
    await onAir(t, t.ben);
    await play(t, t.ben, track('t1', 'Big Thief'));
    const { room } = await t.call(t.ben, 'get_room', { p_person: t.ben });
    const sections = [...room.sections.filter((s) => s.kind !== 'recent'), { kind: 'recent', title: 'x', visibility: 'hidden', trackIds: [] }];
    await t.api.rpc('save_room', { p_room: { ...room, sections }, p_tracks: [] });
    assert.equal((await t.song()).status, 'playing');
    assert.deepEqual(await t.call(t.anna, 'get_artist_friends', { p_artist: 'Big Thief' }), []);
    await t.call(t.ben, 'set_now_playing', { p_track: null, p_note: null });
    assert.equal(await t.song(), null);
  });

  test('an artist’s page names friends who played them while sharing, with their most played song', async () => {
    const t = await friendly();
    await play(t, t.ben, track('secret', 'Big Thief'));
    assert.deepEqual(await t.call(t.anna, 'get_artist_friends', { p_artist: 'Big Thief' }), []);
    await onAir(t, t.ben);
    for (const id of ['a', 'b', 'a', 'other']) {
      await t.api.clock.advance(MIN);
      await play(t, t.ben, track(id, id === 'other' ? 'Someone Else' : 'Big Thief'));
    }
    const got = await t.call(t.anna, 'get_artist_friends', { p_artist: ' big thief' });
    assert.deepEqual(got.map((f) => [f.person.id, f.track.id]), [[t.ben, 'a']]);
    const stranger = await t.api.signUp();
    assert.deepEqual(await t.call(stranger, 'get_artist_friends', { p_artist: 'Big Thief' }), []);
  });
});

describe('hand-me-downs', () => {
  const DAY = 24 * 60 * MIN;
  const friendly = async () => {
    const t = await two();
    await t.ask(t.anna, t.ben);
    await t.ask(t.ben, t.anna);
    await onAir(t, t.ben);
    const plays = async (who, artist, times) => {
      for (let i = 0; i < times; i++) {
        await t.api.clock.advance(MIN);
        await play(t, who, track(`${artist}-${i % 2}`, artist));
      }
    };
    const get = async (who = t.anna) => {
      const h = await t.call(who, 'get_hand_me_downs');
      return { pick: h.pick && [h.pick.track.artist, h.pick.person.id, h.pick.because], chart: h.chart.map((c) => [c.track.artist, c.friends, c.people.length]) };
    };
    return { ...t, plays, get };
  };

  test('the pick is something a friend keeps playing that you never have, from someone you share an artist with', async () => {
    const t = await friendly();
    await t.plays(t.ben, 'New To Anna', 5);
    assert.equal((await t.get()).pick, null, 'nothing in common yet');
    await t.plays(t.anna, 'Big Thief', 1);
    await t.plays(t.ben, 'Big Thief', 9);
    await t.plays(t.ben, 'Only Twice', 2);
    assert.deepEqual((await t.get()).pick, ['New To Anna', t.ben, 'Big Thief']);
  });

  test('it stays for the week, even once you’ve played it, and never comes back', async () => {
    const t = await friendly();
    await t.plays(t.anna, 'Big Thief', 1);
    await t.plays(t.ben, 'Big Thief', 3);
    await t.plays(t.ben, 'First', 5);
    assert.equal((await t.get()).pick[0], 'First');
    await t.plays(t.anna, 'First', 1);
    await t.plays(t.ben, 'Second', 12);
    assert.equal((await t.get()).pick[0], 'First');
    await t.api.clock.advance(7 * DAY);
    assert.equal((await t.get()).pick[0], 'Second');
    await t.api.clock.advance(7 * DAY);
    assert.equal((await t.get()).pick, null);
  });

  test('saved artists aren’t picked; off-air songs, strangers and hidden listening never show', async () => {
    const t = await friendly();
    await t.plays(t.anna, 'Big Thief', 1);
    await t.plays(t.ben, 'Big Thief', 1);
    await t.plays(t.ben, 'Saved', 4);
    await t.call(t.anna, 'toggle_save', { p_track: track('Saved-9', 'Saved'), p_saved: true });
    await t.call(t.ben, 'set_sharing', { p_on: false });
    await t.plays(t.ben, 'Private', 6);
    assert.deepEqual(await t.get(), { pick: null, chart: [['Saved', 1, 1], ['Big Thief', 1, 1]] });
    assert.deepEqual(await t.get(await t.api.signUp()), { pick: null, chart: [] });
    await t.call(t.ben, 'set_sharing', { p_on: true });
    await t.plays(t.ben, 'Shared', 4);
    assert.equal((await t.get()).pick[0], 'Shared');
    await t.api.db.query(`insert into app.rooms (user_id, doc, updated_at) values ($1, '{"sections":[{"kind":"recent","visibility":"hidden"}]}', 0)
      on conflict (user_id) do update set doc = excluded.doc`, [t.ben]);
    assert.deepEqual(await t.get(), { pick: null, chart: [] }, 'hidden later takes the pick away too');
  });

  test('stopping being friends takes the pick and the chart away', async () => {
    const t = await friendly();
    await t.plays(t.anna, 'Big Thief', 1);
    await t.plays(t.ben, 'Big Thief', 1);
    await t.plays(t.ben, 'New', 4);
    assert.equal((await t.get()).pick[0], 'New');
    await t.end(t.ben, t.anna);
    assert.deepEqual(await t.get(), { pick: null, chart: [] });
  });

  test('new to you: further down the chart, without anything you play, saved, or were picked', async () => {
    const t = await friendly();
    const fresh = async () => (await t.call(t.anna, 'get_hand_me_downs')).fresh.map((c) => c.track.artist);
    assert.deepEqual(await fresh(), []);
    await t.plays(t.anna, 'Big Thief', 1);
    await t.plays(t.ben, 'Big Thief', 9);
    await t.plays(t.ben, 'Picked', 5); // becomes this week's pick
    await t.plays(t.ben, 'Saved', 2);
    await t.call(t.anna, 'toggle_save', { p_track: track('Saved-9', 'Saved'), p_saved: true });
    for (let i = 0; i < 6; i++) await t.plays(t.ben, `Band ${i}`, 1);
    const h = await t.call(t.anna, 'get_hand_me_downs');
    assert.equal(h.pick.track.artist, 'Picked');
    assert.equal(h.chart.length, 5);
    assert.deepEqual(await fresh(), ['Band 0', 'Band 1', 'Band 2', 'Band 3', 'Band 4']);
    await t.plays(t.anna, 'Band 0', 1); // played it now
    assert.deepEqual(await fresh(), ['Band 1', 'Band 2', 'Band 3', 'Band 4', 'Band 5']);
  });

  test('the chart goes by how many friends, not who has something on repeat, and forgets after two weeks', async () => {
    const t = await friendly();
    const cat = await t.api.signUp({ handle: 'cat', name: 'Cat Roy' });
    await t.ask(t.anna, cat);
    await t.ask(cat, t.anna);
    await onAir(t, cat);
    await t.plays(t.ben, 'Looped', 30);
    await t.plays(t.ben, 'Both', 1);
    await t.plays(cat, 'Both', 1);
    assert.deepEqual((await t.get()).chart, [['Both', 2, 2], ['Looped', 1, 1]]);
    await t.api.clock.advance(15 * DAY);
    assert.deepEqual((await t.get()).chart, []);
  });
});
