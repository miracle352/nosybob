import http from 'node:http'; import { verdict } from './runs.js'; import { line } from './voice.js'; import { safeOrigin } from './safe.js';
const pub = r => ({ id: r.id, at: r.at, origin: r.origin, practice: r.practice, state: r.state, verdict: verdict(r.results), results: r.results });
export function home({ runs, voice, practice, page = () => 'Nosy Bob', check = safeOrigin }) {
  return http.createServer(async (q, r) => {
    const send = (s, b, type = 'application/json') => { r.writeHead(s, { 'content-type': type, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' }); r.end(type === 'application/json' ? JSON.stringify(b) : b); };
    try {
      const u = new URL(q.url, 'http://x'), [, api, kind, id, more] = u.pathname.split('/'), run = kind === 'runs' && runs.all.get(id);
      if (q.method === 'GET' && u.pathname === '/') return send(200, page(), 'text/html; charset=utf-8');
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
