// A second app that shares nothing with the diary: two-step sign-up, a token instead of cookies, odd wording. Written to be awkward.
import http from 'node:http';
import { randomUUID } from 'node:crypto';
export function jotter({ leaky, code, odd }) {
  const tok = new Map(),
    jots = new Map();
  const page = `<!doctype html><title>Jotter</title><nav><a href="https://example.com">Blog</a> <button id=out hidden>Log out</button></nav><div id=a></div><script>
const a = document.getElementById('a'), T = () => localStorage.t, api = (p, o = {}) => fetch('/api/' + p, { ...o, headers: { ...(T() && { authorization: 'Bearer ' + T() }) } }).then(r => r.json());
const html = h => a.innerHTML = h, on = (id, f) => document.getElementById(id).onclick = f, v = id => document.getElementById(id).value;
function start() { if (T()) return home(); html('<h1>Jotter</h1><button id=b>${odd ? 'Begin' : 'Get started'}</button>'); on('b', () => { html('<input id=u placeholder="Pick a username"><input id=e type=email placeholder=Email><input id=p type=password placeholder=Password><input id=q type=password placeholder="Password again"><label><input id=c type=checkbox required> I agree to the terms</label><button id=go>Create account</button>'); on('go', async () => { if (v('p') !== v('q') || !document.getElementById('c').checked) return; localStorage.t = (await api('join', { method: 'POST', body: v('e') })).token; home(); }); }); }
async function home() { const l = await api('jots'); html('<input placeholder="Search jots"><button id=n>${odd ? 'Blank sheet' : 'New jot'}</button>' + l.map(j => '<p><a href="#' + j.id + '">' + j.title + '</a></p>').join('')); on('n', () => { html('<input id=t placeholder=Title><textarea id=x placeholder=Body></textarea><button id=d>Delete</button><button id=s>${odd ? 'Tuck away' : 'Save'}</button>'); on('s', async () => { const j = await api('jots', { method: 'POST', body: JSON.stringify({ title: v('t'), text: v('x') }) }); location.hash = j.id; one(); }); }); if (location.hash) one(); }
async function one() { const j = await api('jots/' + location.hash.slice(1)); const p = document.createElement('pre'); p.textContent = j.text; a.append(p); } start();</script>`;
  return http.createServer(async (q, r) => {
    let b = '';
    for await (const c of q) b += c;
    const s = (n, o) => {
        r.writeHead(n, { 'content-type': 'application/json' });
        r.end(JSON.stringify(o));
      },
      me = tok.get(q.headers.authorization?.slice(7)),
      k = `${q.method} ${q.url}`;
    if (k === 'GET /.well-known/nosybob.txt') return r.end(code);
    if (k === 'GET /') {
      r.writeHead(200, { 'content-type': 'text/html' });
      return r.end(page);
    }
    if (k === 'POST /api/join') {
      const t = randomUUID();
      tok.set(t, b);
      return s(200, { token: t });
    }
    if (!me) return s(401, {});
    if (k === 'POST /api/jots') {
      const id = randomUUID();
      jots.set(id, { id, by: me, ...JSON.parse(b) });
      return s(200, { id });
    }
    if (k === 'GET /api/jots')
      return s(
        200,
        [...jots.values()].filter(j => j.by === me).map(({ id, title }) => ({ id, title })),
      );
    const j = jots.get(q.url.split('/').pop());
    return j && (leaky || j.by === me) ? s(200, j) : s(404, {});
  });
}
