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
test('a report never promises safety', () => {
  const t = report({ id: 'x', at: 'y', origin: 'z', results: [R('a', 'held')] });
  assert.match(t, /not a promise/);
});
