import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { makeFiler, report } from '../src/file.js';
const R = (check, verdict = 'leaked') => ({ check, verdict, why: 'w' }),
  serve = async fn => {
    const s = http.createServer(async (q, r) => {
      let b = [];
      for await (const c of q) b.push(c);
      b = Buffer.concat(b).toString();
      const [st, o] = await fn(q, b);
      r.writeHead(st, { 'content-type': 'application/json' });
      r.end(JSON.stringify(o));
    });
    await new Promise(r => s.listen(0, '127.0.0.1', r));
    return [
      `http://127.0.0.1:${s.address().port}`,
      () => {
        s.close();
        s.closeAllConnections();
      },
    ];
  };
test('Box: survives a blip, reuses the folder, files a report', async () => {
  let n = 0,
    ups = 0,
    up;
  const [url, stop] = await serve((q, b) => {
    if (q.url.startsWith('/upload') && ++ups === 1) return [500, { error: 'oauth_unreachable' }];
    if (q.url === '/2.0/folders')
      return ++n === 1 ? [500, { error: 'oauth_unreachable' }] : [409, { context_info: { conflicts: [{ id: '42' }] } }];
    up = b;
    return [201, { entries: [{}] }];
  });
  const f = await makeFiler({ url, pause: 5 })(
    { id: 'abcdef12-0', at: '2026-12-27T06:00:00.000Z', origin: 'https://x.y', results: [R('Bob opens /#1')] },
    [],
  );
  assert.match(f.name, /leaked abcdef12\.txt$/);
  assert.ok(up.indexOf('name="attributes"') < up.indexOf('name="file"'));
  assert.match(up, /"id":"42"/);
  assert.match(up, /Bob got in/);
  stop();
});
test('Box: a case file per app, with the picture only when he got in', async () => {
  const made = [],
    ups = [];
  let id = 100;
  const [url, stop] = await serve((q, b) => {
    if (q.url === '/2.0/folders') {
      const { name, parent } = JSON.parse(b);
      made.push(`${parent.id}/${name}`);
      return [201, { id: String(++id) }];
    }
    const at = JSON.parse(/name="attributes"\r\n\r\n(.*)\r\n/.exec(b)[1]);
    ups.push(`${at.parent.id}/${at.name}`);
    return [201, { entries: [{}] }];
  });
  const file = makeFiler({ url, pause: 5, label: () => 'Dear/Diary', picture: () => Buffer.from([0xff, 0xd8, 0xff]) }),
    run = (id, verdict) => ({
      id,
      at: '2026-12-29T02:10:00.000Z',
      origin: 'https://x.y',
      results: [R('Bob opens /#1', verdict)],
    });
  const one = await file(run('aaaaaaaa-1', 'leaked'), []),
    two = await file(run('bbbbbbbb-2', 'held'), []);
  assert.deepEqual(made, ['0/Nosy Bob', '101/Dear-Diary']); // each folder made once, and no slash in a name
  assert.deepEqual(ups, [
    '102/2026-12-29 02-10 leaked aaaaaaaa.txt',
    '102/2026-12-29 02-10 leaked aaaaaaaa proof.jpg',
    '102/2026-12-29 02-10 held bbbbbbbb.txt',
  ]);
  assert.equal(one.folder, '102');
  assert.equal(one.proof, '2026-12-29 02-10 leaked aaaaaaaa proof.jpg');
  assert.equal(two.proof, undefined);
  stop();
});
test('a report never promises safety', () => {
  const t = report({ id: 'x', at: 'y', origin: 'z', results: [R('a', 'held')] });
  assert.match(t, /not a promise/);
});
