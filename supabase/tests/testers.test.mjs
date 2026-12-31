// The Android tester form on earshot.lol/android: anyone can sign up without an account, the list can't be read back
// from outside, and a bot can't fill it.
//
//   npm run test:server
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { freshDb, MIN } from './harness.mjs';

const rows = async (api) => (await api.db.query('select email, phone, country from app.testers order by email')).rows;
const maya = { p_email: 'maya@example.com', p_phone: 'Pixel 8', p_country: 'CA' };

describe('signing up to test the Android app', () => {
  test('works without an account, and signing up twice changes nothing', async () => {
    const api = await freshDb({ seed: false });
    await api.as(null);
    await api.rpc('join_testers', { ...maya, p_email: '  Maya@Example.com ', p_phone: ' Pixel 8 ' });
    await api.rpc('join_testers', { ...maya, p_phone: 'Galaxy A12', p_country: 'BR' }); // no error, no change
    assert.deepEqual(await rows(api), [{ email: 'maya@example.com', phone: 'Pixel 8', country: 'CA' }]);
  });

  test('refuses what isn’t one email, a phone or a country', async () => {
    const api = await freshDb({ seed: false });
    for (const p_email of [null, '', 'maya', 'maya@', '@example.com', 'maya@example', 'ma ya@example.com', 'a@b.co,c@d.co', `${'a'.repeat(250)}@example.com`]) {
      assert.equal(await api.fails('join_testers', { ...maya, p_email }), 'bad-email', p_email);
    }
    for (const p_phone of [null, '', ' x ', 'x'.repeat(61)]) assert.equal(await api.fails('join_testers', { ...maya, p_phone }), 'bad-phone', p_phone);
    for (const p_country of [null, '', 'ca', 'Canada']) assert.equal(await api.fails('join_testers', { ...maya, p_country }), 'bad-country', p_country);
    assert.deepEqual(await rows(api), []);
  });

  test('a bot in a hurry is slowed down; real people a minute later get in', async () => {
    const api = await freshDb({ seed: false });
    for (let i = 0; i < 60; i++) await api.rpc('join_testers', { ...maya, p_email: `bot${i}@example.com` });
    assert.equal(await api.fails('join_testers', maya), 'busy');
    await api.clock.advance(MIN + 1);
    assert.equal(await api.fails('join_testers', maya), null);
  });

  test('the list itself is out of reach from outside', async () => {
    const api = await freshDb({ seed: false });
    const res = await api.db.query("select has_table_privilege('anon', 'app.testers', 'select') as a, has_table_privilege('authenticated', 'app.testers', 'select') as b, has_schema_privilege('anon', 'app', 'usage') as c");
    assert.deepEqual(res.rows[0], { a: false, b: false, c: false });
  });
});
