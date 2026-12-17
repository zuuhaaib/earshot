// The limit on how many requests one person can make (limit_requests, which Supabase's API runs before each request).
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, MIN } from './harness.mjs';

const DAY = 24 * 60 * MIN;

/** Make a request the way Supabase's API does: logged in as someone, in one transaction, the limit first. */
async function ask(db, uid, { role = 'authenticated', method = 'POST', readOnly = false } = {}) {
  await db.exec(`begin ${readOnly ? 'read only' : ''};
    select set_config('test.uid', '${uid ?? ''}', true), set_config('request.method', '${method}', true), set_config('request.path', '/rpc/get_crate', true);
    set local role ${role};`);
  try {
    await db.query('select public.limit_requests()');
    await db.exec('commit');
    return 'ok';
  } catch (e) {
    await db.exec('rollback');
    return `${JSON.parse(e.detail).status} ${JSON.parse(e.message).message}`;
  }
}

describe('a limit on requests', () => {
  test('300 a minute each, and it lets up the next minute', async () => {
    const { db, clock, signUp } = await freshDb({ seed: false });
    const anna = await signUp();
    const ben = await signUp();
    for (let i = 0; i < 300; i++) assert.equal(await ask(db, anna), 'ok');
    assert.equal(await ask(db, anna), '429 too-many');
    assert.equal(await ask(db, ben), 'ok', 'someone else is fine');
    await clock.advance(MIN);
    assert.equal(await ask(db, anna), 'ok');
    assert.equal((await db.query('select count(*)::int as n from app.request_counts')).rows[0].n, 2, 'one row each, reused');
  });

  test('20,000 a day each, adding up all their rows', async () => {
    const { db, clock, signUp } = await freshDb({ seed: false });
    const anna = await signUp();
    const day = Math.floor(clock.now / DAY);
    await db.exec(`insert into app.request_counts (user_id, minute, this_minute, day, today) values ('${anna}', 0, 5, ${day}, 12000), ('${anna}', 0, 5, ${day}, 7999)`);
    assert.equal(await ask(db, anna), 'ok');
    assert.equal(await ask(db, anna), '429 too-many');
    await clock.advance(DAY);
    assert.equal(await ask(db, anna), 'ok');
  });

  test('our own server and people who aren’t logged in aren’t counted', async () => {
    const { db } = await freshDb({ seed: false });
    for (const role of ['anon', 'service_role']) assert.equal(await ask(db, null, { role }), 'ok');
    assert.equal((await db.query('select count(*)::int as n from app.request_counts')).rows[0].n, 0);
  });

  test('no way round it: everything big can be counted, and GET is refused', async () => {
    const { db, signUp } = await freshDb({ seed: false });
    const anna = await signUp();
    assert.equal(await ask(db, anna, { method: 'GET', readOnly: true }), '405 not-post');
    assert.equal(await ask(db, anna, { readOnly: true }), 'ok', 'the two small ones that stay read-only');
    const uncounted = await db.query(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
      and p.provolatile <> 'v' and has_function_privilege('authenticated', p.oid, 'execute') order by 1`);
    assert.deepEqual(uncounted.rows.map((r) => r.proname), ['handle_available', 'may_listen']);
  });

  test('if the counting breaks, requests still go through', async () => {
    const { db, signUp } = await freshDb({ seed: false });
    const anna = await signUp();
    await db.exec('drop table app.request_counts');
    assert.equal(await ask(db, anna), 'ok');
  });

  test('deleting your account deletes your count', async () => {
    const { db, signUp } = await freshDb({ seed: false });
    const anna = await signUp();
    await ask(db, anna);
    await db.exec(`delete from auth.users where id = '${anna}'`);
    assert.equal((await db.query('select count(*)::int as n from app.request_counts')).rows[0].n, 0);
  });
});
