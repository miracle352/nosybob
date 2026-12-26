import test from 'node:test'; import assert from 'node:assert/strict';
import { diary, map } from '../demo/diary.js'; import { run } from '../src/run.js'; import { Sprites, cause } from '../src/sprites.js'; import { withComputers, withBrowsers } from '../src/computers.js'; import { explore } from '../src/explore.js'; import { existsSync } from 'node:fs'; import { fakeFly } from './fake-fly.js';
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
async function world(opts, leaky, fn) { const f = fakeFly(opts), d = diary({ leaky, code: 'c' }); const base = await listen(f.srv), origin = await listen(d); try { await fn({ f, origin, fly: new Sprites({ token: 't', base }) }); } finally { for (const s of [f.srv, d]) { s.close(); s.closeAllConnections(); } f.done(); } }
const go = ({ fly, origin }) => withComputers(fly, origin, people => run({ origin, code: 'c', map, people }));
test('leaky diary, from two separate computers', () => world({ busyOnce: true }, true, async w => { const o = await go(w); assert.deepEqual(o.results.map(r => r.verdict), ['held', 'leaked', 'leaked', 'leaked', 'leaked', 'broken', 'broken']); assert.equal(w.f.sprites.size, 0); }));
test('fixed diary, from two separate computers', () => world({}, false, async w => assert.deepEqual((await go(w)).results.map(r => r.verdict), ['held', 'held', 'held', 'held', 'held', 'works', 'works'])));
test('network is locked before Bob is forked, and Bob inherits it', () => world({}, true, async w => withComputers(w.fly, w.origin, async () => { assert.ok(w.f.calls.indexOf('POST policy/network') < w.f.calls.indexOf('POST fork')); for (const s of w.f.sprites.values()) assert.deepEqual(s.rules, [{ action: 'allow', domain: '127.0.0.1' }]); })));
test('a failed fork is reported and nothing is left running', () => world({ failFork: true }, true, async w => { await assert.rejects(go(w), /busy/); assert.equal(w.f.sprites.size, 0); }));
const skip = !existsSync(process.env.CHROME ?? '/usr/bin/google-chrome') && 'no browser here';
for (const leaky of [true, false]) test(`${leaky ? 'leaky' : 'fixed'} diary, never described, a browser on each computer`, { skip }, () => world({}, leaky, async w => {
  const o = await withBrowsers(w.fly, w.origin, send => explore({ origin: w.origin, code: 'c', send })), v = o.results.map(r => r.verdict);
  assert.ok(v.length > 3 && !v.includes('unfinished'), JSON.stringify(o)); assert.equal(v.includes('leaked'), leaky); assert.equal(w.f.sprites.size, 0); }));
test('errors show the cause, not the adverts', () => { const m = cause('npm error code EACCES\nnpm error path /x\nnpm notice New major version!\nnpm error A complete log of this run'); assert.match(m, /EACCES/); assert.doesNotMatch(m, /notice|complete log/); });
