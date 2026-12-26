// A pretend Fly: each Sprite is a folder, exec really runs the command there.
import http from 'node:http'; import { mkdtempSync, mkdirSync, writeFileSync, cpSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join, dirname } from 'node:path'; import { execFile } from 'node:child_process';
export function fakeFly({ failFork, busyOnce } = {}) {
  const sprites = new Map(), calls = [], root = mkdtempSync(join(tmpdir(), 'fly-')); let busy = busyOnce;
  const srv = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), parts = u.pathname.split('/').slice(3), name = parts[0]; let b = ''; for await (const c of req) b += c;
    const out = (s, o, h) => { res.writeHead(s, h); res.end(o ? JSON.stringify(o) + '\n' : ''); };
    if (req.headers.authorization !== 'Bearer t' || req.headers['sprites-api-version'] !== '2026-12-01') return out(401, { error: 'bad' });
    calls.push(`${req.method} ${parts.slice(1).join('/') || (name ? 'sprite' : 'create')}`);
    if (busy) { busy = false; return out(429, { error: 'rate_limited' }, { 'retry-after': '0.01' }); }
    if (!name) { const j = JSON.parse(b), d = join(root, j.name); if ('labels' in j) return out(403, { error: 'this token cannot choose sprite labels' }); mkdirSync(d); sprites.set(j.name, { d }); return out(201, {}); }
    const s = sprites.get(name); if (!s) return out(404, { error: 'gone' });
    if (req.method === 'DELETE') { sprites.delete(name); return out(204); }
    if (parts[1] === 'fs') { const f = join(s.d, u.searchParams.get('path')); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, b); return out(200, {}); }
    if (parts[1] === 'policy') { s.rules = JSON.parse(b).rules; rmSync(join(s.d, 'tmp'), { recursive: true, force: true }); /* a cold restart empties /tmp */ return out(200, {}); }
    if (parts[1] === 'checkpoint') { cpSync(s.d, s.d + '.cp', { recursive: true }); s.cp = 1; return out(200, { type: 'checkpoint' }); }
    if (parts[1] === 'fork') { if (failFork) return out(200, { type: 'error', error: { code: 'fork_source_busy', message: 'busy' } }); const n = JSON.parse(b).new_sprite_name, d = join(root, n); cpSync(s.d + '.cp', d, { recursive: true }); sprites.set(n, { d, rules: s.rules }); return out(200, { type: 'fork' }); }
    if (parts[1] === 'exec') { const argv = JSON.parse(b).argv; if (JSON.parse(argv[2]).jar.includes('.nosybob/')) return out(200, { type: 'exec', exit_status: 0, stdout: JSON.stringify({ error: 'EACCES' }) }); /* fs/write makes folders as root, commands run as sprite */ const a = argv.map(x => x.replaceAll('/home/sprite/', join(s.d, 'home/sprite/'))); return execFile(a[0], a.slice(1), (e, stdout, stderr) => out(200, { type: 'exec', exit_status: e ? e.code : 0, stdout, stderr })); }
    out(404, { error: 'no such call' });
  });
  return { srv, sprites, calls, done: () => rmSync(root, { recursive: true, force: true }) };
}
