import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { diary } from '../demo/diary.js';
import { jotter } from './jotter.js';
import { Eyes } from '../src/eyes.js';
import { explore } from '../src/explore.js';
const chrome = process.env.CHROME ?? '/usr/bin/google-chrome',
  skip = !existsSync(chrome) && 'no browser here';
async function go(srv, brain) {
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${srv.address().port}`,
    eyes = new Eyes({ origin, chrome });
  try {
    return await explore({ origin, code: 'c', send: c => eyes.do(c), brain });
  } finally {
    await eyes.close();
    srv.close();
    srv.closeAllConnections();
  }
}
const say = o => JSON.stringify(o, null, 1),
  leaks = o => o.results.filter(r => r.verdict === 'leaked').map(r => r.check.split(' ')[0]);
test('diary, never described: leaks found', { skip }, async () => {
  const o = await go(diary({ leaky: true, code: 'c' }));
  assert.ok(leaks(o).includes('Bob') && leaks(o).includes('Someone'), say(o));
  assert.equal(o.asked, 0);
  assert.ok(
    o.results.some(r => r.verdict === 'leaked' && r.check === 'Bob opens /#1'),
    'opening the link itself must be caught ' + say(o),
  );
});
test('diary, never described: fixed one is clean', { skip }, async () => {
  const o = await go(diary({ leaky: false, code: 'c' }));
  assert.ok(o.results.length > 2 && o.results.every(r => r.verdict === 'held'), say(o));
});
test('awkward app with tokens: Bob leaks, logged out does not', { skip }, async () => {
  const o = await go(jotter({ leaky: true, code: 'c' }));
  assert.ok(leaks(o).length && leaks(o).every(w => w === 'Bob'), say(o));
});
test('awkward app, fixed: clean', { skip }, async () => {
  const o = await go(jotter({ leaky: false, code: 'c' }));
  assert.ok(o.results.length > 2 && o.results.every(r => r.verdict === 'held'), say(o));
});
test('odd wording without a brain is unfinished, not a pass', { skip }, async () => {
  const o = await go(jotter({ leaky: true, code: 'c', odd: true }));
  assert.deepEqual(
    o.results.map(r => r.verdict),
    ['unfinished'],
    say(o),
  );
});
test('odd wording with a brain gets through, and the brain never sees the word', { skip }, async () => {
  const seen = [],
    brain = async q => {
      seen.push(JSON.stringify(q.view));
      const i = q.view.items.find(i => ['Begin', 'Blank sheet', 'Tuck away'].includes(i.label));
      return i ? { do: 'click', n: i.n } : { do: 'stuck' };
    };
  const o = await go(jotter({ leaky: true, code: 'c', odd: true }), brain);
  assert.ok(leaks(o).includes('Bob'), say(o));
  assert.ok(o.asked > 0);
  assert.ok(!seen.some(s => /(alice|bob)-[0-9a-f]{16}/.test(s)), 'the word reached the brain');
});
test('a brain that tries something silly is ignored', { skip }, async () => {
  const o = await go(jotter({ leaky: true, code: 'c', odd: true }), async q => ({ do: 'click', n: 999 }));
  assert.deepEqual(
    o.results.map(r => r.verdict),
    ['unfinished'],
  );
});
