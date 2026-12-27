// A pretend Fly: each Sprite is a folder, exec really runs the command there.
import http from 'node:http';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFile, spawn } from 'node:child_process';
export function fakeFly({ failFork, busyOnce, limit = Infinity, lag = 0 } = {}) {
  /* limit: how many Sprites this account may have. lag: deleted ones keep counting for this many more requests, as on real Fly. */
  const sprites = new Map(),
    dying = new Map(),
    calls = [],
    root = mkdtempSync(join(tmpdir(), 'fly-'));
  let busy = busyOnce,
    refused = 0;
  let port = 21000 + Math.floor(Math.random() * 9000);
  const real = (s, x) => x.replaceAll('/home/sprite/', join(s.d, 'home/sprite/')).replaceAll('/no-such', '');
  const start = s => {
    s.port ??= ++port;
    s.proc?.kill();
    if (s.svc)
      s.proc = spawn(
        s.svc.argv[0],
        s.svc.argv.slice(1).map(x => real(s, x)),
        {
          env: {
            ...process.env,
            ...s.svc.env,
            PLAYWRIGHT_BROWSERS_PATH: undefined,
            CHROME: process.env.CHROME ?? '/usr/bin/google-chrome',
            NB_PORT: s.port,
          },
        },
      );
  };
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'),
      parts = u.pathname.split('/').slice(3),
      name = parts[0];
    let b = '';
    for await (const c of req) b += c;
    const out = (s, o, h) => {
      res.writeHead(s, h);
      res.end(o ? JSON.stringify(o) + '\n' : '');
    };
    if (req.headers.authorization !== 'Bearer t' || req.headers['sprites-api-version'] !== '2026-12-01')
      return out(401, { error: 'bad' });
    calls.push(`${req.method} ${parts.slice(1).join('/') || (name ? 'sprite' : 'create')}`);
    for (const [n, k] of dying) k <= 1 ? dying.delete(n) : dying.set(n, k - 1);
    const full = () => sprites.size + dying.size >= limit && (refused++, true);
    if (busy) {
      busy = false;
      return out(429, { error: 'rate_limited' }, { 'retry-after': '0.01' });
    }
    if (!name && req.method === 'GET') return out(200, { sprites: [...sprites.keys(), ...dying.keys()].map(name => ({ name })) });
    if (!name) {
      const j = JSON.parse(b),
        d = join(root, j.name);
      if (Object.keys(j).some(k => k !== 'name')) return out(403, { error: 'this token cannot choose that' });
      if (full()) return out(402, { error: 'sprite limit reached for this plan' });
      mkdirSync(d);
      sprites.set(j.name, { d });
      return out(201, {});
    }
    const s = sprites.get(name);
    if (!s) return out(404, { error: 'gone' });
    if (req.method === 'DELETE') {
      s.proc?.kill();
      sprites.delete(name);
      if (lag) dying.set(name, lag);
      return out(204);
    }
    if (parts[1] === 'fs') {
      const f = join(s.d, u.searchParams.get('path'));
      mkdirSync(dirname(f), { recursive: true });
      writeFileSync(f, b);
      if (f.endsWith('package.json')) s.rootPkg = true;
      return out(200, {});
    }
    if (parts[1] === 'policy') {
      s.rules = JSON.parse(b).rules;
      rmSync(join(s.d, 'tmp'), { recursive: true, force: true });
      /* a cold restart empties /tmp and restarts services */ start(s);
      return out(200, {});
    }
    if (parts[1] === 'checkpoint') {
      cpSync(s.d, s.d + '.cp', { recursive: true });
      s.cp = 1;
      return out(200, { type: 'checkpoint' });
    }
    if (parts[1] === 'fork') {
      if (failFork) return out(200, { type: 'error', error: { code: 'fork_source_busy', message: 'busy' } });
      if (full()) return out(402, { error: 'sprite limit reached for this plan' });
      const n = JSON.parse(b).new_sprite_name,
        d = join(root, n);
      cpSync(s.d + '.cp', d, { recursive: true });
      const f = { d, rules: s.rules, svc: s.svc };
      sprites.set(n, f);
      start(f);
      return out(200, { type: 'fork' });
    }
    if (parts[1] === 'services') {
      s.svc = JSON.parse(b).process;
      start(s);
      return out(200, {});
    }
    if (parts[1] === 'exec') {
      const argv = JSON.parse(b).argv;
      if (argv[0] === 'mkdir') s.mine = argv[2];
      if (argv[0] === 'sudo') return out(200, { type: 'exec', exit_status: s.rules ? 100 : 0, stdout: '' });
      if (argv[1]?.endsWith('cli.js'))
        return out(200, {
          type: 'exec',
          exit_status: s.rules || !JSON.parse(b).env.PLAYWRIGHT_BROWSERS_PATH ? 1 : 0,
          stdout: '',
        });
      if (argv[0] === 'npm') {
        if (s.mine !== argv[3] || s.rootPkg) return out(200, { type: 'exec', exit_status: 243, stderr: 'EACCES' });
        if (s.rules) return out(200, { type: 'exec', exit_status: 1, stderr: 'network locked' });
        symlinkSync(new URL('../node_modules', import.meta.url).pathname, join(s.d, 'home/sprite/nosybob-kit/node_modules'));
        return out(200, { type: 'exec', exit_status: 0, stdout: '' });
      }
      if (argv[2]?.includes('.nosybob/') && JSON.parse(argv[2]).jar?.includes('.nosybob/'))
        return out(200, { type: 'exec', exit_status: 0, stdout: JSON.stringify({ error: 'EACCES' }) });
      /* fs/write makes folders as root, commands run as sprite */ const a = argv.map(x => real(s, x));
      return execFile(a[0], a.slice(1), { maxBuffer: 2e7, env: { ...process.env, NB_PORT: s.port } }, (e, stdout, stderr) =>
        out(200, { type: 'exec', exit_status: e ? e.code : 0, stdout, stderr }),
      );
    }
    out(404, { error: 'no such call' });
  });
  return {
    srv,
    sprites,
    dying,
    calls,
    get refused() {
      return refused;
    },
    done: () => rmSync(root, { recursive: true, force: true }),
  };
}
