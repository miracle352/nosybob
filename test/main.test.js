// The real start-up file, exactly as it runs on the Sprite, with a pretend Fly, gateway, Pinecone and model around it.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { diary } from '../demo/diary.js';
import { pretendMail, pretendModel, pretendPinecone } from '../demo/pretend.js';
import { makeTicket } from '../src/keys.js';
import { fakeFly } from './fake-fly.js';

const chrome = process.env.CHROME ?? '/usr/bin/google-chrome',
  skip = !existsSync(chrome) && 'no browser here';
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));

test('a whole night on the real start-up file, and the desk the morning after', { skip }, async () => {
  const dir = mkdtempSync('/tmp/main-'),
    fly = fakeFly(),
    pine = await pretendPinecone(),
    post = await pretendMail(),
    app = diary({ code: 'demo' });
  const model = await pretendModel(m =>
    /morning/.test(m[0].content)
      ? "I got into Dear Diary, and that's new. Check who owns a page before you send it."
      : '{"say":"Ask me about the diary."}',
  );
  // Box: records the folders it's asked for and the files put in them.
  const box = { folders: [], files: [] },
    boxSrv = http.createServer(async (q, r) => {
      const b = [];
      for await (const c of q) b.push(c);
      const t = Buffer.concat(b).toString('latin1');
      if (q.url === '/2.0/folders') {
        const { name, parent } = JSON.parse(t);
        box.folders.push({ name, parent: parent.id });
        return r.end(JSON.stringify({ id: `f${box.folders.length}` }));
      }
      const at = JSON.parse(/name="attributes"\r\n\r\n(.*?)\r\n/.exec(t)[1]);
      box.files.push({ name: at.name, parent: at.parent.id, jpg: t.includes('image/jpeg') });
      r.writeHead(201);
      r.end('{"entries":[{}]}');
    });
  // The gateway hands each call to the right service, like Fly's does.
  const to = { pinecone: pine.url, custom_api: model.url, agentmail: post.url, box: await listen(boxSrv) };
  const gateway = http.createServer(async (q, r) => {
    if (q.url === '/list')
      return r.end(JSON.stringify({ connections: Object.keys(to).map(provider => ({ provider, id: 'x1' })) }));
    const [, name, rest] = /^\/(\w+)\/x1(.*)$/.exec(q.url);
    const parts = [];
    for await (const c of q) parts.push(c);
    const b = Buffer.concat(parts);
    const a = await fetch(to[name] + rest, {
      method: q.method,
      headers: {
        'content-type': q.headers['content-type'] ?? 'application/json',
        'x-pinecone-api-version': q.headers['x-pinecone-api-version'] ?? '',
      },
      body: b.length ? b : undefined,
    });
    r.writeHead(a.status, { 'content-type': 'application/json' });
    r.end(await a.text());
  });
  writeFileSync(`${dir}/token`, 't\n');
  const port = 30000 + Math.floor(Math.random() * 9000),
    env = {
      ...process.env,
      PORT: port,
      DATA: dir,
      OWNER: 'Ada',
      PRACTICE: await listen(app),
      GATEWAY: await listen(gateway),
      SPRITES_API: await listen(fly.srv),
    };
  const me = spawn(process.execPath, [new URL('../src/main.js', import.meta.url).pathname], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let said = '';
  me.stdout.on('data', d => (said += d));
  me.stderr.on('data', d => (said += d));
  try {
    const base = `http://127.0.0.1:${port}/api/`,
      night = async method =>
        (await fetch(base + 'nightly', { method, headers: { 'x-night': readFileSync(`${dir}/nightkey`, 'utf8') } })).json();
    for (let i = 0; !said.includes('home on') && i < 100; i++) await new Promise(r => setTimeout(r, 100));
    assert.match(said, /runs on\. connectors: pinecone, custom_api, agentmail, box/);
    await night('POST');
    while ((await night('GET')).busy) await new Promise(r => setTimeout(r, 300));
    const guest = await (await fetch(base + 'desk')).json();
    assert.equal(guest.apps[0].nights[0].verdict, 'leaked', said);
    assert.equal(guest.note.by, 'bob', said);
    assert.match(guest.note.text, /got into Dear Diary/);
    assert.deepEqual(guest.can, { chat: true, remember: true, speak: false, hear: false, go: true, mail: true });
    assert.equal(pine.shelves.nights.size, 1);
    const cookie = (
      await fetch(base + 'desk/in', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ticket: makeTicket(dir) }),
      })
    ).headers
      .get('set-cookie')
      .split(';')[0];
    const mine = await (await fetch(base + 'desk', { headers: { cookie } })).json();
    assert.equal(mine.name, 'Ada');
    // Box: a case file for the diary, with the report and the picture that proves he got in.
    for (let i = 0; !box.files.some(f => f.jpg) && i < 50; i++) await new Promise(r => setTimeout(r, 100));
    assert.deepEqual(
      box.folders.map(f => f.name),
      ['Nosy Bob', 'Dear Diary'],
      said,
    );
    const diaryFolder = mine.apps[0].box;
    assert.equal(typeof diaryFolder, 'string');
    assert.ok(box.files.some(f => f.parent === diaryFolder && /leaked .{8}\.txt$/.test(f.name)));
    assert.ok(box.files.some(f => f.parent === diaryFolder && /proof\.jpg$/.test(f.name) && f.jpg));
    assert.equal(guest.apps[0].box === true || guest.apps[0].box === false, true);
    assert.equal((await (await fetch(base + 'desk')).json()).apps[0].box, true);
    const checked = await new Promise(r =>
      execFile(process.execPath, [new URL('../src/mailcheck.js', import.meta.url).pathname], { env }, (e, out) => r(out)),
    );
    assert.match(checked, /^ok\. He got an email/);
    assert.equal(post.boxes.size, 0);
    assert.equal(fly.sprites.size, 0, 'nothing left running');
    assert.doesNotMatch(said, /Error|undefined/);
  } finally {
    me.kill();
    for (const s of [fly.srv, app, gateway, boxSrv]) {
      s.close();
      s.closeAllConnections();
    }
    pine.stop();
    post.stop();
    model.stop();
    fly.done();
  }
});
