import test from 'node:test';
import assert from 'node:assert/strict';
import { diary, map } from '../demo/diary.js';
import { run } from '../src/run.js';
import { Person } from '../src/person.js';
import { find, makeSecret } from '../src/secret.js';
const on = async (opts, fn) => {
  const s = diary({ code: 'c', ...opts });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  try {
    return await fn(`http://127.0.0.1:${s.address().port}`);
  } finally {
    s.close();
    s.closeAllConnections();
  }
};
const verdicts = o => Object.fromEntries(o.results.map(r => [r.check, r.verdict]));
test('leaky diary: every planted bug is caught', () =>
  on({ leaky: true }, async origin =>
    assert.deepEqual(Object.values(verdicts(await run({ origin, code: 'c', map }))), [
      'held',
      'leaked',
      'leaked',
      'leaked',
      'leaked',
      'broken',
      'broken',
    ]),
  ));
test('fixed diary: no false alarms', () =>
  on({ leaky: false }, async origin =>
    assert.deepEqual(Object.values(verdicts(await run({ origin, code: 'c', map }))), [
      'held',
      'held',
      'held',
      'held',
      'held',
      'works',
      'works',
    ]),
  ));
test('will not run without the owner code', () =>
  on({}, async origin => {
    await assert.rejects(run({ origin, code: 'wrong', map }), /owner code/);
    await assert.rejects(run({ origin, map }), /owner code/);
  }));
test('a broken setup is unfinished, never a pass', () =>
  on({}, async origin =>
    assert.deepEqual(verdicts(await run({ origin, code: 'c', map: { ...map, signup: { method: 'POST', path: '/nope' } } })), {
      setup: 'unfinished',
    }),
  ));
test('people cannot be sent to another site', () =>
  on({}, async origin => assert.rejects(new Person('Bob', origin).go({ path: 'https://example.com/' }), /refusing/)));
test('finds the word in disguise, ignores near misses', () => {
  for (let i = 0; i < 200; i++) {
    const s = makeSecret('alice'),
      t = 'x'.repeat(i % 7) + s + ' end';
    assert.equal(find(s, t), 'plain');
    assert.equal(find(s, Buffer.from(t).toString('base64')), 'base64');
    assert.equal(find(s, Buffer.from(t).toString('hex')), 'hex');
    assert.equal(find(s, Buffer.from('x'.repeat(i % 7) + makeSecret('alice') + ' end').toString('base64')), null);
  }
});
test('the diary can be tested twice in a row', () =>
  on({ leaky: true, restock: 100 }, async origin => {
    for (let i = 0; i < 2; i++) {
      const o = await run({ origin, code: 'c', map });
      assert.equal(o.results.at(-1).verdict, 'broken');
      await new Promise(r => setTimeout(r, 200));
    }
  }));
