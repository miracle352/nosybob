import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { Regulars, compare } from '../src/regulars.js';
import { Runs } from '../src/runs.js';
import { makeReporter } from '../src/github.js';
import { makeTray } from '../src/file.js';
import { home } from '../src/home.js';
const bad = { type: 'result', check: 'Bob asks for GET /notes/1', verdict: 'leaked', why: 'w' },
  shut = { ...bad, verdict: 'held' },
  lost = { type: 'result', check: 'Alice signs up', verdict: 'unfinished', why: 'w' };
test('he opens one issue, stays quiet while nothing changes, survives a lost night, and closes it when fixed', async () => {
  const dir = mkdtempSync('/tmp/nights-'),
    plan = [bad, bad, lost, shut, shut, bad],
    did = [];
  const gh = http.createServer(async (q, r) => {
    let b = '';
    for await (const c of q) b += c;
    did.push(`${q.method} ${q.url}`);
    assert.doesNotMatch(b, /alice-[0-9a-f]{8}/);
    r.writeHead(201);
    r.end(JSON.stringify({ number: 7, html_url: 'https://github.com/a/b/issues/7' }));
  });
  await new Promise(r => gh.listen(0, '127.0.0.1', r));
  const runs = new Runs({ dir, perDay: 1, start: async ({ tell }) => tell(plan.shift()) }),
    rs = new Regulars({
      file: join(dir, 'r.json'),
      runs,
      owns: async () => true,
      report: makeReporter({ url: `http://127.0.0.1:${gh.address().port}`, repo: 'a/b' }),
    });
  rs.add({ origin: 'https://x.y', code: 'c', mine: true });
  const news = [];
  for (let i = 0; i < 6; i++) news.push((await rs.round())[0].news);
  assert.deepEqual(news, ['started', 'still', 'lost', 'fixed', 'fine', 'started']);
  assert.deepEqual(did, [
    'POST /repos/a/b/issues',
    'POST /repos/a/b/issues/7/comments',
    'PATCH /repos/a/b/issues/7',
    'POST /repos/a/b/issues',
  ]);
  assert.equal(new Regulars({ file: join(dir, 'r.json') }).all[0].nights.length, 6);
  gh.close();
  gh.closeAllConnections();
});
test('taking the code down stops the visits', async () => {
  const dir = mkdtempSync('/tmp/nights-'),
    rs = new Regulars({ file: join(dir, 'r.json'), runs: null, owns: async () => false });
  rs.add({ origin: 'https://x.y', code: 'c' });
  await rs.round();
  assert.equal(rs.all.length, 1);
  await rs.round();
  assert.equal(rs.all.length, 0);
});
test('a lost night is never a fix', () => assert.equal(compare({ leaks: ['a'] }, { verdict: 'unfinished', leaks: [] }), 'lost'));
test('reports wait for Box and go up later', async () => {
  const f = join(mkdtempSync('/tmp/tray-'), 'b.json');
  let up = false;
  const got = [],
    o = {
      file: f,
      filer: async r => {
        if (!up) throw new Error('oauth_unreachable');
        return { name: r.id };
      },
      find: id => ({ id }),
      filed: (r, x) => got.push(x.name),
    };
  const a = makeTray(o);
  a.put('1', []);
  a.put('2', []);
  await a.empty();
  assert.equal(a.waiting, 2);
  up = true;
  const b = makeTray(o);
  await b.empty();
  assert.deepEqual(got, ['1', '2']);
  assert.equal(b.waiting, 0);
});
test('only the schedule can start a round, and notebooks do not show the code', async () => {
  const key = 'k'.repeat(40),
    a = { id: 'i', origin: 'https://x.y', code: 'topsecretcode', mine: true, nights: [] };
  let n = 0;
  const rs = {
    all: [a],
    get: () => a,
    view: Regulars.prototype.view ?? new Regulars({ file: '/nope' }).view,
    round: async () => {
      n++;
      return [];
    },
  };
  const s = home({ runs: { all: new Map() }, regulars: rs, nightKey: key });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const u = `http://127.0.0.1:${s.address().port}/api/`;
  assert.equal((await fetch(u + 'nightly', { method: 'POST' })).status, 404);
  assert.equal(n, 0);
  assert.equal((await fetch(u + 'nightly', { method: 'POST', headers: { 'x-night': key } })).status, 200);
  assert.equal(n, 1);
  assert.doesNotMatch(await (await fetch(u + 'regulars')).text(), /topsecret/);
  s.close();
  s.closeAllConnections();
});
