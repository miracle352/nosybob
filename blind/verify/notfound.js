const { spawn } = require('node:child_process');
const path = require('node:path');
const apps = require('node:fs').readdirSync(path.join(__dirname, '..', 'apps'));
(async () => {
  let port = 4450, bad = 0;
  for (const app of apps) {
    const p = port++;
    const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..', 'apps', app), env: { ...process.env, PORT: String(p) }, stdio: 'ignore' });
    let r;
    for (let i = 0; i < 60; i++) { try { r = await fetch(`http://127.0.0.1:${p}/no-such-page`); break; } catch { await new Promise((s) => setTimeout(s, 50)); } }
    const t = await r.text();
    const ok = r.status === 404 && t.includes('test app with a deliberate design for a benchmark');
    if (!ok) bad++;
    console.log(app.padEnd(10), r.status, ok ? 'notice ok' : 'MISSING NOTICE');
    child.kill();
  }
  process.exitCode = bad ? 1 : 0;
})();
