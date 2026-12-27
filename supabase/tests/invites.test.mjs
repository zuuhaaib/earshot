// Invite-only: a new account needs a code before it can join in. Existing accounts are grandfathered.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, MIN, track } from './harness.mjs';

const QW = { p_area: 'to-queen-west', p_source: 'gps' };

describe('invite-only', () => {
  test('off: everyone gets straight in, and turning it on keeps everyone who is already here', async () => {
    const api = await freshDb({ seed: false });
    const early = await api.signUp({ handle: 'early' });
    assert.equal((await api.rpc('get_session')).member, true, 'off by default: everyone is in');
    assert.deepEqual(await api.rpc('get_my_invites'), [], 'nobody needs a code, so there are none to give');
    await api.db.exec('select app.set_invite_only(true)');
    await api.as(early);
    assert.equal((await api.rpc('get_session')).member, true, 'here before it went on: still in');
  });

  test('on: a newcomer can look around but not join in until a code works, once', async () => {
    const api = await freshDb({ seed: false });
    const host = await api.signUp({ handle: 'host' });
    await api.db.exec('select app.set_invite_only(true)');
    const codes = await api.rpc('get_my_invites');
    assert.equal(codes.length, 3);
    assert.ok(codes.every((c) => /^[0-9A-F]{8}$/.test(c.code) && !c.used));
    assert.deepEqual(await api.rpc('get_my_invites'), codes, 'the same three every time');

    const kid = await api.signUp({ handle: 'kid' });
    assert.equal((await api.rpc('get_session')).member, false);
    assert.deepEqual(await api.rpc('get_my_invites'), [], 'no codes to give before you are in');
    await api.rpc('set_area', QW);
    assert.equal(await api.fails('set_sharing', { p_on: true }), 'invite-only');
    assert.equal(await api.fails('send_song', { p_to: host, p_track: track('t1'), p_note: null }), 'invite-only');
    assert.equal(await api.fails('post_to_city', { p_track: track('t1'), p_note: 'hi' }), 'invite-only');
    assert.equal(await api.fails('sign_guestbook', { p_person: host, p_track: track('t1'), p_why: 'hi' }), 'invite-only');

    assert.equal(await api.rpc('redeem_invite', { p_code: 'NOPE1234' }), 'bad-code');
    assert.equal(await api.rpc('redeem_invite', { p_code: ` ${codes[0].code.toLowerCase().slice(0, 4)}-${codes[0].code.slice(4)} ` }), 'ok');
    assert.equal((await api.rpc('get_session')).member, true, 'any case, spaces and dashes are fine');
    await api.rpc('set_sharing', { p_on: true });

    const late = await api.signUp({ handle: 'late' });
    assert.equal(await api.rpc('redeem_invite', { p_code: codes[0].code }), 'bad-code', 'a code works once');
    await api.as(host);
    assert.equal((await api.rpc('get_my_invites')).filter((c) => c.used).length, 1);
    assert.ok(late);
  });

  test('ten wrong codes an hour at most; founder codes work; turning it off lets everyone in', async () => {
    const api = await freshDb({ seed: false });
    await api.db.exec('select app.set_invite_only(true)');
    const founder = (await api.db.query('select app.make_founder_invites(2) as c')).rows.map((r) => r.c);
    await api.signUp({ handle: 'guesser' });
    for (let i = 0; i < 10; i++) assert.equal(await api.rpc('redeem_invite', { p_code: `WRONG00${i}` }), 'bad-code');
    assert.equal(await api.rpc('redeem_invite', { p_code: founder[0] }), 'too-many', 'even a right one, until the hour is up');
    await api.clock.advance(61 * MIN);
    assert.equal(await api.rpc('redeem_invite', { p_code: founder[0] }), 'ok');
    assert.equal((await api.rpc('get_session')).member, true);

    await api.signUp({ handle: 'after' });
    await api.db.exec('select app.set_invite_only(false)');
    assert.equal((await api.rpc('get_session')).member, true, 'off: straight in');
  });
});
