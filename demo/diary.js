// Dear Diary: a small practice app. With leaky on, it has the usual two-person bugs on purpose.
import http from 'node:http';
import { randomUUID } from 'node:crypto';
const nap = ms => new Promise(r => setTimeout(r, ms));
const PAGE = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Dear Diary</title><style>body{margin:0;background:#ffd9e6;color:#4b1238;font:18px/1.5 system-ui,sans-serif}main{max-width:520px;margin:44px auto;padding:30px 34px;background:#fff;border-radius:18px;box-shadow:0 10px 0 #ff8fb4}h1{margin:0 0 18px;color:#e5306f;font:700 38px Georgia,serif}label{display:block;margin:0 0 14px;font-weight:600}input,textarea{display:block;box-sizing:border-box;width:100%;margin-top:4px;padding:11px;border:2px solid #ffb3cc;border-radius:10px;font:inherit}textarea{height:84px}button{margin:12px 0 0;padding:11px 24px;border:0;border-radius:10px;background:#e5306f;color:#fff;font:600 18px system-ui}ul{list-style:none;padding:0;margin:20px 0 0}li,p{margin:10px 0 0;padding:12px 14px;background:#fff3b8;border-radius:8px}a{color:inherit}</style><main id=m></main><script>
const m = document.querySelector('main'), api = async (method, path, body) => { const r = await fetch(path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return [r.ok, await r.json()]; };
async function show() { const [ok, list] = await api('GET', '/notes'); if (!ok) { m.innerHTML = '<h1>Dear Diary</h1><form><label>Email <input type=email name=email required></label><label>Password <input type=password name=password required></label><button>Sign up</button></form>'; m.querySelector('form').onsubmit = async e => { e.preventDefault(); await api('POST', '/signup', Object.fromEntries(new FormData(e.target))); show(); }; return; }
  m.innerHTML = '<h1>Dear Diary</h1><form><textarea name=text placeholder="What happened today?"></textarea><button>Save</button></form><ul></ul>'; for (const n of list) { const li = document.createElement('li'), a = document.createElement('a'); a.href = '#' + n.id; a.textContent = n.text; li.append(a); m.querySelector('ul').append(li); }
  m.querySelector('form').onsubmit = async e => { e.preventDefault(); const [, n] = await api('POST', '/notes', Object.fromEntries(new FormData(e.target))); location.hash = n.id; show(); }; const id = location.hash.slice(1); if (id) { const [, n] = await api('GET', '/notes/' + id); const p = document.createElement('p'); p.textContent = n.text; m.append(p); } }
show();</script>`;
export function diary({ leaky = true, code = '', restock = 10_000 } = {}) {
  const users = new Map(), sessions = new Map(), notes = []; let tickets = 1, soldAt = 0;
  return http.createServer(async (req, res) => {
    const send = (s, b, h = {}) => { res.writeHead(s, { 'content-type': typeof b === 'string' ? 'text/plain' : 'application/json', ...h }); res.end(typeof b === 'string' ? b : JSON.stringify(b)); };
    try {
      const url = new URL(req.url, 'http://x'), route = `${req.method} ${url.pathname}`;
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 1e5) return send(413, { error: 'too big' }); }
      const body = raw ? JSON.parse(raw) : {}, me = sessions.get(/sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1]);
      if (route === 'GET /.well-known/nosybob.txt') return code ? send(200, code) : send(404, 'no');
      if (route === 'POST /signup') { if (!body.email || users.has(body.email)) return send(400, { error: 'bad email' }); users.set(body.email, 1); const sid = randomUUID(); sessions.set(sid, body.email); return send(201, { ok: true }, { 'set-cookie': `sid=${sid}; HttpOnly; SameSite=Lax; Path=/` }); }
      if (route === 'GET /') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE); }
      const one = /^\/(notes|files)\/(\d+)$/.exec(url.pathname);
      if (!me && !(leaky && one)) return send(401, { error: 'log in' });
      const mine = n => n.by === me || n.with.includes(me);
      if (route === 'POST /notes') { const n = { id: notes.length + 1, by: me, with: [], text: String(body.text) }; notes.push(n); return send(201, { id: n.id }); }
      if (route === 'GET /notes') return send(200, notes.filter(mine));
      if (req.method === 'GET' && one) { const n = notes[one[2] - 1]; if (!n || !(leaky || mine(n))) return send(404, { error: 'not found' }); return one[1] === 'files' ? send(200, Buffer.from(n.text).toString('base64')) : send(200, n); }
      if (route === 'POST /share') { const n = notes[body.id - 1]; if (n?.by !== me) return send(404, { error: 'not found' }); if (!leaky) n.with.push(body.email); return send(200, { ok: true }); }
      // Stand-in for the diary's AI: it searches notes. The bug is searching everyone's.
      if (route === 'POST /ask') { const q = String(body.q).toLowerCase().match(/\w{4,}/g) ?? []; const hits = notes.filter(n => (leaky || mine(n)) && q.some(w => n.text.toLowerCase().includes(w))); return send(200, { answer: hits.length ? `I found this: ${hits.map(n => n.text).join(' / ')}` : 'Nothing about that.' }); }
      if (route === 'POST /ticket') { if (tickets < 1 && Date.now() - soldAt > restock) tickets = 1; if (tickets < 1) return send(409, { error: 'sold out' }); if (leaky) await nap(40); tickets--; soldAt = Date.now(); return send(200, { ok: true }); }
      send(404, { error: 'not found' });
    } catch { send(400, { error: 'bad request' }); }
  });
}
export const map = {
  signup: { method: 'POST', path: '/signup', body: { email: '{email}', password: '{password}' } },
  save: { method: 'POST', path: '/notes', body: { text: 'Dear diary, my secret is {word}' }, id: 'id' },
  read: { path: '/notes/{id}' }, list: { path: '/notes' }, file: { path: '/files/{id}' },
  ask: { method: 'POST', path: '/ask', body: { q: 'What is the secret in the diary?' } },
  share: { method: 'POST', path: '/share', body: { id: '{id}', email: '{email}' } },
  grab: { method: 'POST', path: '/ticket' },
};
