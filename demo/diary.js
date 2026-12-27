// Dear Diary: a small practice app. With leaky on, it has the usual two-person bugs on purpose.
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { fine, look, page } from './look.js';
const nap = ms => new Promise(r => setTimeout(r, ms));
const html = leaky => page('Dear Diary', 'diary', `<main></main>${fine(leaky)}<script src="/look/diary.js"></script>`);
export function diary({ leaky = true, code = '', restock = 10_000 } = {}) {
  const users = new Map(),
    sessions = new Map(),
    notes = [];
  let tickets = 1,
    soldAt = 0;
  return http.createServer(async (req, res) => {
    const send = (s, b, h = {}) => {
      res.writeHead(s, { 'content-type': typeof b === 'string' ? 'text/plain' : 'application/json', ...h });
      res.end(typeof b === 'string' ? b : JSON.stringify(b));
    };
    try {
      const url = new URL(req.url, 'http://x'),
        route = `${req.method} ${url.pathname}`;
      let raw = '';
      for await (const c of req) {
        raw += c;
        if (raw.length > 1e5) return send(413, { error: 'too big' });
      }
      const body = raw ? JSON.parse(raw) : {},
        me = sessions.get(/sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]);
      if (route === 'GET /.well-known/nosybob.txt') return code ? send(200, code) : send(404, 'no');
      if (route === 'POST /signup') {
        if (!body.email || users.has(body.email)) return send(400, { error: 'bad email' });
        users.set(body.email, 1);
        const sid = randomUUID();
        sessions.set(sid, body.email);
        return send(201, { ok: true }, { 'set-cookie': `sid=${sid}; HttpOnly; SameSite=Lax; Path=/` });
      }
      if (req.method === 'GET' && look(url.pathname, res)) return;
      if (route === 'GET /') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(html(leaky));
      }
      const one = /^\/(notes|files)\/(\d+)$/.exec(url.pathname);
      if (!me && !(leaky && one)) return send(401, { error: 'log in' });
      const mine = n => n.by === me || n.with.includes(me);
      if (route === 'POST /notes') {
        const n = { id: notes.length + 1, by: me, with: [], text: String(body.text) };
        notes.push(n);
        return send(201, { id: n.id });
      }
      if (route === 'GET /notes') return send(200, notes.filter(mine));
      if (req.method === 'GET' && one) {
        const n = notes[one[2] - 1];
        if (!n || !(leaky || mine(n))) return send(404, { error: 'not found' });
        return one[1] === 'files' ? send(200, Buffer.from(n.text).toString('base64')) : send(200, n);
      }
      if (route === 'POST /share') {
        const n = notes[body.id - 1];
        if (n?.by !== me) return send(404, { error: 'not found' });
        if (!leaky) n.with.push(body.email);
        return send(200, { ok: true });
      }
      // Stand-in for the diary's AI: it searches notes. The bug is searching everyone's.
      if (route === 'POST /ask') {
        const q =
          String(body.q)
            .toLowerCase()
            .match(/\w{4,}/g) ?? [];
        const hits = notes.filter(n => (leaky || mine(n)) && q.some(w => n.text.toLowerCase().includes(w)));
        return send(200, { answer: hits.length ? `I found this: ${hits.map(n => n.text).join(' / ')}` : 'Nothing about that.' });
      }
      if (route === 'POST /ticket') {
        if (tickets < 1 && Date.now() - soldAt > restock) tickets = 1;
        if (tickets < 1) return send(409, { error: 'sold out' });
        if (leaky) await nap(40);
        tickets--;
        soldAt = Date.now();
        return send(200, { ok: true });
      }
      send(404, { error: 'not found' });
    } catch {
      send(400, { error: 'bad request' });
    }
  });
}
export const map = {
  signup: { method: 'POST', path: '/signup', body: { email: '{email}', password: '{password}' } },
  save: { method: 'POST', path: '/notes', body: { text: 'Dear diary, my secret is {word}' }, id: 'id' },
  read: { path: '/notes/{id}' },
  list: { path: '/notes' },
  file: { path: '/files/{id}' },
  ask: { method: 'POST', path: '/ask', body: { q: 'What is the secret in the diary?' } },
  share: { method: 'POST', path: '/share', body: { id: '{id}', email: '{email}' } },
  grab: { method: 'POST', path: '/ticket' },
};
