import http from 'node:http'; import { gzipSync } from 'node:zlib'; import { readFileSync, readdirSync } from 'node:fs'; import { verdict } from './runs.js'; import { line } from './voice.js'; import { safeOrigin } from './safe.js';
const pub = r => ({ id: r.id, at: r.at, origin: r.origin, practice: r.practice, state: r.state, verdict: verdict(r.results), results: r.results });
const SITE = new URL('../site/', import.meta.url), KIND = { js: 'text/javascript', css: 'text/css', webp: 'image/webp', woff2: 'font/woff2' };
// Only files that are really in site/dist can be asked for, so there is no path to climb out of.
const files = new Map(readdirSync(new URL('dist/', SITE)).map(f => ['/site/' + f, [readFileSync(new URL('dist/' + f, SITE)), KIND[f.split('.').pop()]]])), index = readFileSync(new URL('index.html', SITE), 'utf8');
const packed = new Map([...files].filter(([, [, t]]) => t.startsWith('text/')).map(([k, [b]]) => [k, gzipSync(b)]));
const RULES = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; media-src blob:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
export function home({ runs, voice, practice, page = () => index, check = safeOrigin }) {
  return http.createServer(async (q, r) => {
    const send = (s, b, type = 'application/json') => { r.writeHead(s, { 'content-type': type, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': RULES, 'cache-control': /^(image|font)/.test(type) ? 'public, max-age=86400' : type.startsWith('text/') ? 'no-cache' : 'no-store' }); r.end(type === 'application/json' ? JSON.stringify(b) : b); };
    try {
      const u = new URL(q.url, 'http://x'), [, api, kind, id, more] = u.pathname.split('/'), run = kind === 'runs' && runs.all.get(id);
      if (q.method === 'GET' && u.pathname === '/') return send(200, page(), 'text/html; charset=utf-8');
      if (q.method === 'GET' && files.has(u.pathname)) { const [b, t] = files.get(u.pathname), z = t.startsWith('text/') && /gzip/.test(q.headers['accept-encoding'] ?? ''); if (z) { r.setHeader('content-encoding', 'gzip'); r.setHeader('vary', 'accept-encoding'); } return send(200, z ? packed.get(u.pathname) : b, t); }
      if (api !== 'api') return send(404, { error: 'Not found' });
      if (q.method === 'POST' && kind === 'runs' && !id) {
        if (!/^application\/json/.test(q.headers['content-type'] ?? '')) return send(415, { error: 'Send JSON.' });
        let b = ''; for await (const c of q) { b += c; if (b.length > 2000) return send(413, { error: 'Too big' }); }
        const { app, code } = b ? JSON.parse(b) : {}, who = q.headers['fly-client-ip'] ?? q.socket.remoteAddress;
        if (!runs.start) return send(503, { error: 'Live runs are off right now.' });
        if (app && !(typeof app === 'string' && typeof code === 'string' && /^[\w-]{12,80}$/.test(code))) return send(400, { error: 'Give the address of your app and the code you put on it.' });
        let origin; if (app) try { origin = await check(app); } catch (e) { return send(400, { error: e.message }); }
        return send(202, { id: runs.add({ ...(app ? { origin, code } : practice), practice: !app, who }).id, ahead: runs.waiting.length });
      }
      if (q.method === 'GET' && kind === 'best') { const b = runs.best(); return b ? send(200, { ...pub(b), events: b.events }) : send(404, { error: 'No saved run yet' }); }
      if (q.method === 'GET' && run && !more) return send(200, pub(run));
      if (q.method === 'GET' && run && more === 'voice' && voice) { if (run.state === 'waiting' || run.state === 'running') return send(409, { error: 'Not finished' }); return send(200, await voice(line(run.results)), 'audio/mpeg'); }
      if (q.method === 'GET' && run && more === 'live') { r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
        let stop = () => {}; const beat = setInterval(() => r.write(': still here\n\n'), 15_000), done = () => { clearInterval(beat); stop(); };
        q.on('close', done); stop = runs.watch(id, e => { r.write(`data: ${JSON.stringify(e)}\n\n`); if (e.type === 'end') { done(); r.end(); } }); return; }
      send(404, { error: 'Not found' });
    } catch (e) { if (r.headersSent) return r.end(); if (e.status) return send(e.status, { error: e.message }); console.error(e.message); send(e instanceof SyntaxError ? 400 : 500, { error: 'That did not work.' }); }
  });
}
