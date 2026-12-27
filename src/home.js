import http from 'node:http'; import { timingSafeEqual } from 'node:crypto'; import { owns } from './run.js'; import { gzipSync } from 'node:zlib'; import { readFileSync, readdirSync } from 'node:fs'; import { verdict } from './runs.js'; import { line } from './voice.js'; import { safeOrigin } from './safe.js';
const pub = r => ({ id: r.id, at: r.at, origin: r.origin, practice: r.practice, state: r.state, verdict: verdict(r.results), results: r.results });
const SITE = new URL('../site/', import.meta.url), KIND = { svg: 'image/svg+xml', png: 'image/png', js: 'text/javascript', css: 'text/css', jpg: 'image/jpeg', mp4: 'video/mp4', woff2: 'font/woff2' };
// Only files that are really in site/files can be asked for, so there is no path to climb out of.
const files = new Map(readdirSync(new URL('files/', SITE)).map(f => ['/site/' + f, [readFileSync(new URL('files/' + f, SITE)), KIND[f.split('.').pop()]]])), index = readFileSync(new URL('index.html', SITE), 'utf8');
const packed = new Map([...files].filter(([, [, t]]) => t.startsWith('text/')).map(([k, [b]]) => [k, gzipSync(b)]));
const RULES = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
export function home({ runs, regulars, nightKey, voice, practice, owned = owns, page = () => index, check = safeOrigin }) {
  let round = { busy: false, last: null }; const night = k => { const a = Buffer.from(String(k ?? '')), b = Buffer.from(nightKey ?? ''); return b.length > 20 && a.length === b.length && timingSafeEqual(a, b); };
  return http.createServer(async (q, r) => {
    const send = (s, b, type = 'application/json') => { r.writeHead(s, { 'content-type': type, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': RULES, 'cache-control': /^(image|font|video)/.test(type) ? 'public, max-age=86400' : type.startsWith('text/') ? 'no-cache' : 'no-store' }); r.end(type === 'application/json' ? JSON.stringify(b) : b); };
    try {
      const u = new URL(q.url, 'http://x'), [, api, kind, id, more] = u.pathname.split('/'), run = kind === 'runs' && runs.all.get(id);
      if (q.method === 'GET' && u.pathname === '/') return send(200, page(), 'text/html; charset=utf-8');
      if (q.method === 'GET' && files.has(u.pathname)) { const [b, t] = files.get(u.pathname), part = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range ?? '');
        if (t === 'video/mp4') { r.setHeader('accept-ranges', 'bytes'); if (part && (part[1] || part[2])) { const from = part[1] ? +part[1] : Math.max(0, b.length - part[2]), to = part[1] && part[2] ? Math.min(+part[2], b.length - 1) : b.length - 1; if (from > to) { r.setHeader('content-range', `bytes */${b.length}`); return send(416, { error: 'No such part' }); } r.setHeader('content-range', `bytes ${from}-${to}/${b.length}`); return send(206, b.subarray(from, to + 1), t); } }
        const z = t.startsWith('text/') && /gzip/.test(q.headers['accept-encoding'] ?? ''); if (z) { r.setHeader('content-encoding', 'gzip'); r.setHeader('vary', 'accept-encoding'); } return send(200, z ? packed.get(u.pathname) : b, t); }
      if (api !== 'api') return send(404, { error: 'Not found' });
      if (q.method === 'POST' && kind === 'runs' && !id) {
        if (!/^application\/json/.test(q.headers['content-type'] ?? '')) return send(415, { error: 'Send JSON.' });
        let b = ''; for await (const c of q) { b += c; if (b.length > 2000) return send(413, { error: 'Too big' }); }
        const { app, code } = b ? JSON.parse(b) : {}, who = q.headers['fly-client-ip'] ?? q.socket.remoteAddress;
        if (!runs.start) return send(503, { error: 'Live runs are off right now.' });
        if (app && !(typeof app === 'string' && typeof code === 'string' && /^[\w-]{12,80}$/.test(code))) return send(400, { error: 'Give the address of your app and the code you put on it.' });
        let origin; if (app) try { origin = await check(app); } catch (e) { return send(400, { error: e.message }); }
        if (app && !await owned(origin, code)) return send(403, { error: "Bob couldn't find your code at /.well-known/nosybob.txt on that app. Put it there, deploy, and try again." });
        return send(202, { id: runs.add({ ...(app ? { origin, code } : practice), practice: !app, who }).id, ahead: runs.waiting.length });
      }
      if (kind === 'nightly' && regulars) { if (!night(q.headers['x-night'])) return send(404, { error: 'Not found' }); if (q.method === 'POST' && !round.busy) { round = { busy: true, last: null }; regulars.round().then(last => { round = { busy: false, last }; }); } return send(200, round); }
      if (kind === 'ground' && regulars && q.method === 'GET') return send(200, regulars.all.filter(a => a.mine).map(regulars.view));
      if (kind === 'regulars' && regulars) {
        if (q.method === 'GET') { const a = id ? regulars.get(id) : regulars.all.find(a => a.mine); return a ? send(200, regulars.view(a)) : send(404, { error: 'Bob does not visit that app.' }); }
        if (q.method === 'POST' && !id) { if (!/^application\/json/.test(q.headers['content-type'] ?? '')) return send(415, { error: 'Send JSON.' }); let b = ''; for await (const c of q) { b += c; if (b.length > 2000) return send(413, { error: 'Too big' }); } const { app, code } = JSON.parse(b);
          if (typeof app !== 'string' || typeof code !== 'string' || !/^[\w-]{12,80}$/.test(code)) return send(400, { error: 'Give the address of your app and the code you put on it.' });
          let origin; try { origin = await check(app); } catch (e) { return send(400, { error: e.message }); } if (origin === practice?.origin || !await owned(origin, code)) return send(403, { error: 'We could not find your code on that app.' }); return send(201, regulars.view(regulars.add({ origin, code }))); } }
      if (q.method === 'GET' && kind === 'best') { const b = runs.best(); return b ? send(200, { ...pub(b), events: b.events }) : send(404, { error: 'No saved run yet' }); }
      if (q.method === 'GET' && run && !more) return send(200, pub(run));
      if (q.method === 'GET' && run && more === 'shot') { const b = runs.shot(id, u.pathname.split('/')[5] ?? ''); return b ? send(200, b, 'image/jpeg') : send(404, { error: 'No picture' }); }
      if (q.method === 'GET' && run && more === 'voice' && voice) { if (run.state === 'waiting' || run.state === 'running') return send(409, { error: 'Not finished' }); return send(200, await voice(line(run.results)), 'audio/mpeg'); }
      if (q.method === 'GET' && run && more === 'live') { r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
        let stop = () => {}; const beat = setInterval(() => r.write(': still here\n\n'), 15_000), done = () => { clearInterval(beat); stop(); };
        q.on('close', done); stop = runs.watch(id, e => { r.write(`data: ${JSON.stringify(e)}\n\n`); if (e.type === 'end') { done(); r.end(); } }); return; }
      send(404, { error: 'Not found' });
    } catch (e) { if (r.headersSent) return r.end(); if (e.status) return send(e.status, { error: e.message }); console.error(e.message); send(e instanceof SyntaxError ? 400 : 500, { error: 'That did not work.' }); }
  });
}
