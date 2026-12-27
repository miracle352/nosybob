import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const chrome = process.env.CHROME ?? '/usr/bin/google-chrome',
  skip = (!existsSync(chrome) || !existsSync('/usr/bin/certutil')) && 'needs a browser and certutil';
test('a re-signed site opens only once its authority is trusted', { skip }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'ca-')),
    sh = c => execFileSync('sh', ['-c', c], { cwd: d, stdio: 'pipe' });
  sh(`openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.crt -days 2 -subj /CN=LockCA -addext basicConstraints=critical,CA:TRUE -addext keyUsage=critical,keyCertSign
openssl req -newkey rsa:2048 -nodes -keyout s.key -out s.csr -subj /CN=localhost
printf 'subjectAltName=DNS:localhost\\nextendedKeyUsage=serverAuth' > ext; openssl x509 -req -in s.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out s.crt -days 2 -extfile ext`);
  const srv = https.createServer({ key: readFileSync(join(d, 's.key')), cert: readFileSync(join(d, 's.crt')) }, (q, r) => {
    r.setHeader('content-type', 'text/html');
    r.end('<title>Hello</title>');
  });
  await new Promise(r => srv.listen(0, r));
  const APP = `https://localhost:${srv.address().port}`;
  let port = 33000 + Math.floor(Math.random() * 9000);
  const visit = async extra => {
    const NB_PORT = ++port,
      home = mkdtempSync(join(tmpdir(), 'home-')),
      p = spawn(process.execPath, [new URL('../src/window.js', import.meta.url).pathname], {
        env: { PATH: process.env.PATH, HOME: home, CHROME: chrome, APP, NB_PORT, ...extra },
      });
    const ask = b =>
      new Promise((ok, no) => {
        const f = async n => {
          try {
            ok(await (await fetch(`http://127.0.0.1:${NB_PORT}`, { method: 'POST', body: JSON.stringify(b) })).json());
          } catch (e) {
            n ? setTimeout(f, 200, n - 1) : no(e);
          }
        };
        f(150);
      });
    try {
      return [
        await ask({ who: 'bob', op: 'open', url: '/' }),
        await ask({ who: 'bob', op: 'again', call: { method: 'GET', url: APP + '/' } }),
      ];
    } finally {
      p.kill();
    }
  };
  try {
    const [a] = await visit({});
    assert.match(a.error ?? '', /CERT_AUTHORITY/, 'an unknown authority must still be refused');
    const [b, c] = await visit({ NODE_EXTRA_CA_CERTS: join(d, 'ca.crt') });
    assert.equal(b.ok?.title, 'Hello', JSON.stringify(b));
    assert.equal(c.ok?.status, 200, JSON.stringify(c));
  } finally {
    srv.close();
    srv.closeAllConnections();
  }
});
