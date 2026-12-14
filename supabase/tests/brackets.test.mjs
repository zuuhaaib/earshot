// Brackets: nominations, seeding by backing, one vote per matchup, rounds that settle themselves, a champion.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, START, track } from './harness.mjs';

const HOUR = 3_600_000;
const make = (api, { kind = 'song', startsIn = HOUR, size = 8, roundHours = 1 } = {}) =>
  api.db.query(`select app.make_bracket('Test ${kind}s', $1, to_timestamp($2::double precision / 1000), $3, $4) as id`, [
    kind,
    START + startsIn,
    size,
    roundHours,
  ]).then((r) => r.rows[0].id);

describe('brackets', () => {
  test('a bracket for one year, or a stretch of them, turns other releases away', async () => {
    const api = await freshDb({ seed: false });
    await api.signUp({ handle: 'ana' });
    const years = (title, from, to) => api.db.query(
      'select app.make_bracket($1, $2, to_timestamp($3::double precision / 1000), 8, 1, $4, $5) as id',
      [title, 'song', START + HOUR, from, to]).then((r) => r.rows[0].id);
    const nominate = (id, t, year) => ({ p_bracket: id, p_track: { ...track(t), year } });

    const nineties = await years('90s songs', 1990, 1999);
    assert.deepEqual((await api.rpc('get_brackets')).next.years, [1990, 1999]);
    for (const [t, y] of [['a', 1990], ['b', 1999]]) assert.equal(await api.rpc('nominate', nominate(nineties, t, y)), 'ok');
    for (const [t, y] of [['c', 1989], ['d', 2000]]) assert.equal(await api.fails('nominate', nominate(nineties, t, y)), 'wrong-year');
    assert.equal(await api.rpc('nominate', nominate(nineties, 'e', null)), 'ok', 'no year saved: let in');

    const one = await years('2026 songs', 2026, null);
    assert.equal(await api.fails('nominate', nominate(one, 'f', 2025)), 'wrong-year');
    assert.equal(await api.rpc('nominate', nominate(one, 'g', 2026)), 'ok');

    const any = await make(api);
    assert.equal(await api.rpc('nominate', nominate(any, 'h', 1971)), 'ok', 'no rule, any year');
    await assert.rejects(api.db.query("select app.make_bracket('90s artists', 'artist', now(), 8, 1, 1990, 1999)"), /check constraint/);
    await assert.rejects(years('backwards', 1999, 1990), /check constraint/);
  });

  test('nominate, seed by backing, vote, settle rounds, crown a champion', async () => {
    const api = await freshDb({ seed: false });
    const host = await api.signUp({ handle: 'host' });
    await api.db.exec(`select app.make_bracket_host('host')`);
    const id = await make(api);

    for (let i = 1; i <= 8; i++) assert.equal(await api.rpc('nominate', { p_bracket: id, p_track: track(`t${i}`) }), 'ok');
    const fan = await api.signUp({ handle: 'fan' });
    for (const t of ['t9', 't10', 't11']) assert.equal(await api.rpc('nominate', { p_bracket: id, p_track: track(t) }), 'ok');
    assert.equal(await api.rpc('nominate', { p_bracket: id, p_track: track('t12') }), 'too-many', 'three each');
    assert.equal(await api.rpc('nominate', { p_bracket: id, p_track: track('t1') }), 'backed', 'already in: it backs that one');
    assert.equal(await api.fails('nominate', { p_bracket: id, p_track: track('itunes-album:5') }), 'bad-track', 'songs only in a song bracket');

    let view = await api.rpc('get_brackets');
    assert.equal(view.current, null);
    assert.equal(view.next.noms[0].track.id, 't1', 'the most backed first');
    assert.equal(view.next.nomsLeft, 0);
    assert.ok(view.next.noms.every((n) => !('backers' in n)), 'no counts');
    await api.as(host);
    assert.equal((await api.rpc('get_brackets')).next.nomsLeft, null, 'hosts have no limit');

    // nominations close: the 8 most backed, earliest first on a tie, seeded 1 v 8, 4 v 5, 2 v 7, 3 v 6
    await api.clock.set(START + HOUR);
    view = await api.rpc('get_brackets');
    assert.equal(view.next, null);
    const b = view.current;
    assert.equal(b.rounds, 3);
    assert.equal(b.playing, 1);
    assert.equal(b.total, 7);
    assert.deepEqual(b.matchups.map((m) => m.play), [1, 2, 3, 4]);
    assert.equal(b.matchups[1].opensAt, START + 2 * HOUR, 'one at a time, an hour each');
    assert.deepEqual(b.matchups.map((m) => [m.a.seed, m.b.seed]), [[1, 8], [4, 5], [2, 7], [3, 6]]);
    assert.equal(b.matchups[0].a.track.id, 't1');
    assert.equal(b.matchups[0].b.track.id, 't8');
    assert.equal(await api.rpc('nominate', { p_bracket: id, p_track: track('t13') }), 'closed');

    // voting: once each, the split shows only after you vote
    const m1 = b.matchups[0];
    await api.as(fan);
    assert.equal(await api.rpc('vote_bracket', { p_matchup: m1.id, p_pick: m1.b.id }), 'ok');
    assert.equal(await api.rpc('vote_bracket', { p_matchup: m1.id, p_pick: m1.a.id }), 'already', 'no changing your mind');
    assert.equal((await api.rpc('get_brackets')).current.matchups[0].aPct, 0);
    await api.as(host);
    assert.equal((await api.rpc('get_brackets')).current.matchups[0].aPct, null, 'hidden until you vote');
    await api.rpc('vote_bracket', { p_matchup: m1.id, p_pick: m1.a.id });
    assert.equal((await api.rpc('get_brackets')).current.matchups[0].aPct, 50);
    await api.signUp({ handle: 'third' });
    await api.rpc('vote_bracket', { p_matchup: m1.id, p_pick: m1.b.id });
    assert.equal(await api.fails('vote_bracket', { p_matchup: m1.id, p_pick: b.matchups[1].a.id }), 'bad-vote', 'only one of the two');
    assert.equal(await api.rpc('vote_bracket', { p_matchup: b.matchups[1].id, p_pick: b.matchups[1].a.id }), 'not-yet', 'the next one isn’t open yet');

    // the first matchup closes and the second opens: the 8 seed upsets the 1
    await api.clock.set(START + 2 * HOUR);
    view = await api.rpc('get_brackets');
    assert.equal(view.current.playing, 2);
    const first = view.current.matchups[0];
    assert.equal(first.winner, m1.b.id);
    assert.equal(first.closed, true);
    assert.equal(Math.round(first.aPct), 33, 'everyone sees the split once it is over');
    assert.equal(view.current.matchups.length, 4, 'its partner is still to play');
    assert.equal(await api.rpc('vote_bracket', { p_matchup: m1.id, p_pick: m1.a.id }), 'closed');

    // once both halves of a pair are done, their winners meet; with no votes the better seed goes through
    await api.clock.set(START + 3 * HOUR);
    view = await api.rpc('get_brackets');
    assert.deepEqual(view.current.matchups.filter((m) => m.round === 2).map((m) => [m.a.seed, m.b.seed, m.play]), [[8, 4, 5]]);

    // all seven played: 4 beats 8 and 2 beats 3 on seed, then 2 beats 4 in the final
    await api.clock.set(START + 8 * HOUR);
    view = await api.rpc('get_brackets');
    assert.equal(view.current.playing, 8);
    assert.equal(view.current.champion.seed, 2);
    assert.equal(view.current.champion.track.id, 't2');
    assert.equal(view.current.matchups.length, 7);

    // a finished bracket stays up for three days
    await api.clock.set(START + 8 * HOUR + 3 * 24 * HOUR + 1);
    assert.equal((await api.rpc('get_brackets')).current, null);
  });

  test('too few nominations wait a day; five make a bracket of four; backing reorders', async () => {
    const api = await freshDb({ seed: false });
    await api.signUp({ handle: 'ana' });
    const id = await make(api, { size: 16 });
    for (const t of ['t1', 't2', 't3']) await api.rpc('nominate', { p_bracket: id, p_track: track(t) });
    await api.clock.set(START + HOUR);
    let view = await api.rpc('get_brackets');
    assert.equal(view.current, null);
    assert.equal(view.next.startsAt, START + HOUR + 24 * HOUR, 'pushed back a day');

    await api.signUp({ handle: 'bea' });
    for (const t of ['t4', 't5']) await api.rpc('nominate', { p_bracket: id, p_track: track(t) });
    const t5 = (await api.rpc('get_brackets')).next.noms.find((n) => n.track.id === 't5');
    await api.signUp({ handle: 'cal' });
    await api.rpc('back_nomination', { p_nom: t5.id, p_on: true });
    await api.rpc('back_nomination', { p_nom: t5.id, p_on: true });
    view = await api.rpc('get_brackets');
    assert.equal(view.next.noms[0].track.id, 't5', 'two backers beat one');
    assert.equal(view.next.noms[0].backed, true);

    await api.clock.set(START + 25 * HOUR);
    view = await api.rpc('get_brackets');
    assert.equal(view.current.rounds, 2, 'five nominations: the best four');
    assert.deepEqual(view.current.matchups.map((m) => [m.a.track.id, m.b.track.id]), [['t5', 't3'], ['t1', 't2']]);
    assert.equal(await api.fails('back_nomination', { p_nom: t5.id, p_on: false }), 'closed');
  });

  test('talk under a matchup: comments, replies under them, blocking and reporting', async () => {
    const api = await freshDb({ seed: false });
    const ana = await api.signUp({ handle: 'ana' });
    await api.db.exec(`select app.make_bracket_host('ana')`);
    const id = await make(api, { size: 4 });
    for (const t of ['t1', 't2', 't3', 't4']) await api.rpc('nominate', { p_bracket: id, p_track: track(t) });
    await api.clock.set(START + HOUR);
    const [m1, m2] = (await api.rpc('get_brackets')).current.matchups;

    await api.rpc('talk_on_matchup', { p_matchup: m1.id, p_body: '  t1 in a landslide  ', p_parent: null });
    await api.rpc('talk_on_matchup', { p_matchup: m1.id, p_body: '   ', p_parent: null });
    const [c] = await api.rpc('get_matchup_talk', { p_matchup: m1.id });
    const bea = await api.signUp({ handle: 'bea' });
    await api.rpc('talk_on_matchup', { p_matchup: m1.id, p_body: 'no way', p_parent: c.id });
    const cal = await api.signUp({ handle: 'cal' });
    const beaReply = (await api.rpc('get_matchup_talk', { p_matchup: m1.id }))[0].replies[0];
    await api.rpc('talk_on_matchup', { p_matchup: m1.id, p_body: 'both of you are wrong', p_parent: beaReply.id });
    await api.rpc('talk_on_matchup', { p_matchup: m1.id, p_body: 'a whole new point', p_parent: null });
    assert.equal(await api.fails('talk_on_matchup', { p_matchup: m2.id, p_body: 'wrong place', p_parent: c.id }), 'comment-gone');

    let talk = await api.rpc('get_matchup_talk', { p_matchup: m1.id });
    assert.deepEqual(talk.map((x) => [x.body, x.person.handle, x.replies.map((r) => r.body)]), [
      ['t1 in a landslide', 'ana', ['no way', 'both of you are wrong']],
      ['a whole new point', 'cal', []],
    ], 'a reply to a reply goes under the same comment');
    assert.equal((await api.rpc('get_brackets')).current.matchups[0].talk, 4);
    assert.deepEqual(await api.rpc('get_matchup_talk', { p_matchup: m2.id }), []);

    // blocking hides them both ways
    await api.as(ana);
    await api.rpc('block_person', { p_person: cal });
    talk = await api.rpc('get_matchup_talk', { p_matchup: m1.id });
    assert.deepEqual(talk.map((x) => [x.body, x.replies.map((r) => r.body)]), [['t1 in a landslide', ['no way']]]);
    assert.equal((await api.rpc('get_brackets')).current.matchups[0].talk, 2);

    // a report carries a copy of the comment
    await api.as(bea);
    await api.rpc('report_person', { p_person: ana, p_reason: 'spam', p_note: '', p_context: { kind: 'comment', id: c.id } });
    const [{ context }] = (await api.db.query('select context from app.reports')).rows;
    assert.equal(context.body, 't1 in a landslide');
    assert.equal(context.matchup, m1.id);

    // the person who runs earshot can take one down, with its replies
    await api.db.exec(`select app.remove_bracket_talk(${c.id})`);
    assert.equal((await api.rpc('get_matchup_talk', { p_matchup: m1.id })).length, 1);
  });

  test('talk about the nominations: its own thread, replies, deleting, and it closes when the bracket is drawn', async () => {
    const api = await freshDb({ seed: false });
    const ana = await api.signUp({ handle: 'ana' });
    await api.db.exec(`select app.make_bracket_host('ana')`);
    const id = await make(api, { size: 4 });
    for (const t of ['t1', 't2', 't3', 't4']) await api.rpc('nominate', { p_bracket: id, p_track: track(t) });

    await api.rpc('talk_on_nominations', { p_bracket: id, p_body: 'back t4, it deserves it', p_parent: null });
    const [c] = await api.rpc('get_nomination_talk', { p_bracket: id });
    await api.signUp({ handle: 'bea' });
    await api.rpc('talk_on_nominations', { p_bracket: id, p_body: 'it really doesn’t', p_parent: c.id });
    await api.rpc('talk_on_nominations', { p_bracket: id, p_body: 'gone soon', p_parent: null });
    assert.deepEqual((await api.rpc('get_nomination_talk', { p_bracket: id })).map((x) => [x.body, x.replies.map((r) => r.body)]), [
      ['back t4, it deserves it', ['it really doesn’t']],
      ['gone soon', []],
    ]);
    assert.equal((await api.rpc('get_brackets')).next.talk, 3);
    const mine = (await api.rpc('get_nomination_talk', { p_bracket: id }))[1].id;
    await api.rpc('delete_talk', { p_id: mine });
    assert.equal((await api.rpc('get_brackets')).next.talk, 2);
    assert.equal(await api.fails('talk_on_nominations', { p_bracket: 999, p_body: 'hi', p_parent: null }), 'bad-bracket');

    // a report carries the comment and which bracket it was about
    await api.rpc('report_person', { p_person: ana, p_reason: 'spam', p_note: '', p_context: { kind: 'comment', id: c.id } });
    const [{ context }] = (await api.db.query('select context from app.reports')).rows;
    assert.deepEqual([context.body, context.bracket, context.matchup], ['back t4, it deserves it', String(id), null]);

    // drawn: no more talk about the nominations; the matchups have their own
    await api.clock.set(START + HOUR);
    const m1 = (await api.rpc('get_brackets')).current.matchups[0];
    assert.equal(await api.fails('talk_on_nominations', { p_bracket: id, p_body: 'late', p_parent: null }), 'closed');
    assert.equal(await api.fails('talk_on_matchup', { p_matchup: m1.id, p_body: 'wrong place', p_parent: c.id }), 'comment-gone');
    assert.deepEqual(await api.rpc('get_matchup_talk', { p_matchup: m1.id }), [], 'the two never mix');
  });

  test('finished brackets stay browsable, but their talk is read-only', async () => {
    const api = await freshDb({ seed: false });
    await api.signUp({ handle: 'ana' });
    await api.db.exec(`select app.make_bracket_host('ana')`);
    const id = await make(api, { size: 4 });
    for (const t of ['t1', 't2', 't3', 't4']) await api.rpc('nominate', { p_bracket: id, p_track: track(t) });
    await api.clock.set(START + 3.5 * HOUR); // the final is on
    // the first matchup closed hours ago, but you can still talk under it while the bracket runs
    const running = (await api.rpc('get_brackets')).current;
    await api.rpc('talk_on_matchup', { p_matchup: running.matchups[0].id, p_body: 'still mad about this', p_parent: null });
    await api.clock.set(START + 10 * HOUR);
    const done = (await api.rpc('get_brackets')).current;
    assert.ok(done.champion);
    assert.deepEqual((await api.rpc('get_brackets')).past, [], 'the current one isn’t past yet');

    await api.clock.set(START + 10 * HOUR + 4 * 24 * HOUR);
    const view = await api.rpc('get_brackets');
    assert.equal(view.current, null);
    assert.deepEqual(view.past.map((p) => [p.id, p.champion.track.id]), [[String(id), done.champion.track.id]]);
    const old = await api.rpc('get_bracket', { p_bracket: String(id) });
    assert.equal(old.matchups.length, 3);
    assert.equal(await api.fails('talk_on_matchup', { p_matchup: old.matchups[0].id, p_body: 'one more thing', p_parent: null }), 'bracket-over');
    assert.deepEqual((await api.rpc('get_matchup_talk', { p_matchup: old.matchups[0].id })).map((c) => c.body), ['still mad about this'], 'what was said stays readable');
    assert.equal(await api.rpc('get_bracket', { p_bracket: 'nope' }), null);
  });

  test('albums only in an album bracket, members only, and only signed-in people', async () => {
    const api = await freshDb({ seed: false });
    await api.signUp({ handle: 'early' });
    const id = await make(api, { kind: 'album' });
    assert.equal(await api.fails('nominate', { p_bracket: id, p_track: track('t1') }), 'bad-track');
    assert.equal(await api.rpc('nominate', { p_bracket: id, p_track: track('itunes-album:1') }), 'ok');

    await api.db.exec('select app.set_invite_only(true)');
    await api.signUp({ handle: 'newbie' });
    assert.ok((await api.rpc('get_brackets')).next, 'newcomers can look');
    assert.equal(await api.fails('nominate', { p_bracket: id, p_track: track('itunes-album:2') }), 'invite-only');
    await api.as(null);
    assert.equal(await api.fails('get_brackets'), 'not-signed-in');
  });
});
