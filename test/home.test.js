import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { home } from '../src/home.js';
import { Runs, verdict } from '../src/runs.js';
import { line } from '../src/voice.js';
import { safeOrigin } from '../src/safe.js';
import { fakeFly } from './fake-fly.js';
import { Sprites } from '../src/sprites.js';
import { sweep } from '../src/computers.js';
const tmp = () => mkdtempSync(join(tmpdir(), 'runs-')),
  leak = { type: 'result', check: 'Bob opens /#1', verdict: 'leaked', why: 'x', proof: { url: 'u' } };
async function site(opts, fn) {
  const runs = new Runs({ dir: tmp(), ...opts }),
    s = home({
      runs,
      voice: async t => Buffer.from(t),
      practice: { origin: 'https://diary.example', code: 'demo' },
      check: opts.check,
      owned: opts.owned ?? (async () => true),
    });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const b = `http://127.0.0.1:${s.address().port}`;
  const go = (body, h = {}) =>
    fetch(b + '/api/runs', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...h },
      body: JSON.stringify(body ?? {}),
    });
  try {
    await fn({ b, go, runs });
  } finally {
    s.close();
    s.closeAllConnections();
  }
}
test('a run can be started, watched live, watched again and heard', () =>
  site(
    {
      start: async ({ tell }) => {
        tell({ type: 'stage', name: 'computer' });
        await new Promise(r => setTimeout(r, 80));
        tell(leak);
      },
    },
    async ({ b, go }) => {
      const { id } = await (await go()).json(),
        live = await (await fetch(`${b}/api/runs/${id}/live`)).text();
      assert.match(live, /computer[\s\S]*leaked[\s\S]*"end"/);
      assert.equal(await (await fetch(`${b}/api/runs/${id}/live`)).text(), live);
      const best = await (await fetch(b + '/api/best')).json();
      assert.equal(best.id, id);
      assert.equal(best.verdict, 'leaked');
      assert.match(await (await fetch(`${b}/api/runs/${id}/voice`)).text(), /never met Alice/);
    },
  ));
test('one at a time, and the queue has an end', () => {
  let on = 0,
    most = 0;
  return site(
    {
      perPerson: 99,
      line: 2,
      start: async () => {
        most = Math.max(most, ++on);
        await new Promise(r => setTimeout(r, 60));
        on--;
      },
    },
    async ({ go }) => {
      const s = [];
      for (let i = 0; i < 5; i++) s.push((await go()).status);
      assert.deepEqual(s, [202, 202, 202, 429, 429]);
      await new Promise(r => setTimeout(r, 300));
      assert.equal(most, 1);
    },
  );
});
test('limits per person and per day', () =>
  site({ perPerson: 1, perDay: 2, start: async () => {} }, async ({ go }) => {
    const ip = n => ({ 'fly-client-ip': n });
    assert.deepEqual(
      [
        (await go({}, ip('a'))).status,
        (await go({}, ip('a'))).status,
        (await go({}, ip('b'))).status,
        (await go({}, ip('c'))).status,
      ],
      [202, 429, 202, 429],
    );
  }));
test('a crash is unfinished, and hides our details', () =>
  site(
    {
      start: async () => {
        throw new Error('secret token abc');
      },
    },
    async ({ b, go }) => {
      const { id } = await (await go()).json();
      await new Promise(r => setTimeout(r, 50));
      const t = await (await fetch(`${b}/api/runs/${id}/live`)).text();
      assert.match(t, /unfinished/);
      assert.doesNotMatch(t, /abc/);
    },
  ));
test("someone else's app is never shown as the saved run", () =>
  site({ start: async ({ tell }) => tell(leak), check: async a => 'https://' + a }, async ({ b, go }) => {
    assert.equal((await go({ app: 'mine.example', code: 'abcdefabcdef1234' })).status, 202);
    await new Promise(r => setTimeout(r, 50));
    assert.equal((await fetch(b + '/api/best')).status, 404);
    assert.equal((await go({ app: 'mine.example' })).status, 400);
  }));
test('saved runs survive a restart, half-finished ones are not passes', () => {
  const dir = tmp(),
    a = new Runs({ dir, start: () => new Promise(() => {}) }),
    r = a.add({ origin: 'x', who: 'a' });
  const b = new Runs({ dir });
  assert.equal(b.all.get(r.id).state, 'stopped');
  assert.equal(verdict(b.all.get(r.id).results), 'unfinished');
});
test('only public addresses', async () => {
  const to = address => async () => [{ address, family: address.includes(':') ? 6 : 4 }];
  assert.equal(await safeOrigin('my-app.com/x', to('93.184.216.34')), 'https://my-app.com');
  for (const [a, ip] of [
    ['http://a.com', '93.184.216.34'],
    ['https://127.0.0.1', ''],
    ['https://sprite.internal', '1.1.1.1'],
    ['https://a.com', '10.0.0.1'],
    ['https://a.com', '169.254.169.254'],
    ['https://a.com', 'fdaa::1'],
    ['https://a.com', '::ffff:127.0.0.1'],
    ['https://a.com:8080', '1.1.1.1'],
    ['localhost', '1.1.1.1'],
    ['https://[::1]', ''],
  ])
    await assert.rejects(safeOrigin(a, to(ip)), undefined, a + ip);
});
test('Bob only says what happened', () => {
  const r = (verdict, check = 'Bob opens x') => ({ verdict, check });
  assert.match(line([r('leaked')]), /her private note/);
  assert.doesNotMatch(line([r('held')]), /safe|secure/i);
  assert.match(line([r('held'), r('unfinished')]), /don't count/);
  assert.match(line([]), /don't count/);
});
test('leftovers are swept up, home is left alone', async () => {
  const f = fakeFly();
  await new Promise(r => f.srv.listen(0, '127.0.0.1', r));
  for (const n of ['nosybob-home', 'nb-alice-0123abcd', 'nb-bob-0123abcd', 'nb-notes']) f.sprites.set(n, {});
  await sweep(new Sprites({ token: 't', base: `http://127.0.0.1:${f.srv.address().port}` }));
  assert.deepEqual([...f.sprites.keys()], ['nosybob-home', 'nb-notes']);
  f.srv.close();
  f.srv.closeAllConnections();
  f.done();
});
test('the page and its files are served, and nothing else is', async () => {
  const { home } = await import('../src/home.js'),
    s = home({ runs: { all: new Map() } });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const u = `http://127.0.0.1:${s.address().port}`,
    get = p => fetch(u + p);
  const i = await get('/');
  assert.equal(i.status, 200);
  assert.match(i.headers.get('content-security-policy'), /script-src 'self'/);
  const h = await i.text();
  for (const [, f] of h.matchAll(/(?:src|href)="(\/site\/[^"]+)"/g)) assert.equal((await get(f)).status, 200, f);
  assert.match((await get('/site/app.js')).headers.get('content-encoding') ?? '', /gzip/);
  for (const p of ['/site/../package.json', '/site/%2e%2e/package.json', '/site/index.html', '/data/token'])
    assert.equal((await get(p)).status, 404, p);
  s.close();
  s.closeAllConnections();
});
test('film can be asked for in parts, as Safari does', async () => {
  const { home } = await import('../src/home.js'),
    s = home({ runs: { all: new Map() } });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const u = `http://127.0.0.1:${s.address().port}/site/look.mp4`;
  const a = await fetch(u, { headers: { range: 'bytes=0-1' } });
  assert.equal(a.status, 206);
  assert.match(a.headers.get('content-range'), /^bytes 0-1\/\d+$/);
  assert.equal((await a.arrayBuffer()).byteLength, 2);
  assert.equal((await fetch(u, { headers: { range: 'bytes=99999999-' } })).status, 416);
  s.close();
  s.closeAllConnections();
});
test('pictures are kept for a run, and other apps are forgotten after a day', async () => {
  const { Runs } = await import('../src/runs.js'),
    { mkdtempSync } = await import('node:fs'),
    dir = mkdtempSync('/tmp/shots-'),
    jpg = Buffer.from([0xff, 0xd8, 1]).toString('base64'),
    start = async ({ tell }) => {
      tell({ type: 'shot', who: 'bob', jpg });
      tell({ type: 'result', check: 'x', verdict: 'held', why: 'y' });
    };
  const rs = new Runs({ dir, start }),
    r = rs.add({ origin: 'https://a.b', code: 'c', who: '1' });
  while (r.state !== 'done') await new Promise(r => setTimeout(r, 5));
  assert.equal(rs.shot(r.id, '1').length, 3);
  assert.equal(rs.shot(r.id, '../1'), null);
  assert.ok(!JSON.stringify(r.events).includes(jpg));
  r.at = new Date(Date.now() - 2 * 864e5).toISOString();
  rs.tidy();
  assert.equal(rs.shot(r.id, '1'), null);
});
test('an app without the code is turned away before any computer is made', () =>
  site(
    {
      start: async () => {
        throw new Error('should not start');
      },
      check: async a => a,
      owned: async () => false,
    },
    async ({ go, runs }) => {
      const r = await go({ app: 'https://somebody.example', code: 'bob-aaaaaaaaaaaaaaaa' });
      assert.equal(runs.all.size, 0);
      assert.equal(r.status, 403);
      assert.match((await r.json()).error, /couldn't find your code/);
    },
  ));
