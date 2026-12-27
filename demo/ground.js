// The proving ground: three small apps Bob was never told about, each built differently.
// pinboard leaks through its pages, helpdesk leaks through a list, vault is built properly.
import http from 'node:http'; import { randomBytes, randomUUID } from 'node:crypto';
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), form = async q => { let b = ''; for await (const c of q) { b += c; if (b.length > 1e5) throw new Error('too big'); } return q.headers['content-type']?.includes('json') ? JSON.parse(b || '{}') : Object.fromEntries(new URLSearchParams(b)); };
const page = (title, css, body) => `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>${title}</title><style>${css}</style><body>${body}`;
function base({ code, css, title }, routes) {
  const users = new Map(), sessions = new Map();
  return http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'), me = sessions.get(/sid=([\w-]+)/.exec(q.headers.cookie ?? '')?.[1]);
    const send = (s, body, type = 'text/html; charset=utf-8', h = {}) => { r.writeHead(s, { 'content-type': type, ...h }); r.end(body); }, go = (to, h = {}) => send(303, '', 'text/plain', { location: to, ...h });
    const html = (b, s = 200) => send(s, page(title, css, b)), json = (o, s = 200) => send(s, JSON.stringify(o), 'application/json');
    const join = (name, pw) => { if (!name || !pw || users.has(name)) return null; users.set(name, pw); const sid = randomUUID(); sessions.set(sid, name); return { 'set-cookie': `sid=${sid}; HttpOnly; SameSite=Lax; Path=/` }; };
    try { if (u.pathname === '/.well-known/nosybob.txt') return send(200, code, 'text/plain'); await routes({ q, u, me, html, json, go, send, join, body: () => form(q) }); }
    catch { if (!r.headersSent) send(400, 'bad request', 'text/plain'); }
  });
}
// Server-made pages and a numbered address for every paste. Anyone who guesses the number reads it.
export function pinboard({ code = '', leaky = true } = {}) {
  const pastes = [];
  return base({ code, title: 'Pinboard', css: 'body{margin:0;font:16px/1.5 Georgia,serif;background:#f4efe1;color:#2b2416}main{max-width:560px;margin:40px auto;padding:0 20px}h1{font-size:40px;margin:0 0 20px}label{display:block;margin:12px 0 4px}input,textarea{width:100%;box-sizing:border-box;padding:8px;font:inherit;border:1px solid #8a7a55;background:#fffdf6}textarea{height:120px}button{margin-top:14px;padding:8px 18px;font:inherit;background:#2b2416;color:#f4efe1;border:0}.p{background:#fffdf6;border-left:4px solid #c6a64a;padding:10px 14px;margin:10px 0}a{color:#7a5a12}' }, async ({ q, u, me, html, go, join, body }) => {
    const mine = () => pastes.filter(p => p.by === me);
    if (u.pathname === '/' && !me) return html('<main><h1>Pinboard</h1><p>Pin things you want to keep.</p><p><a href="/account/new">Create account</a></p></main>');
    if (u.pathname === '/account/new' && q.method === 'GET') return html('<main><h1>New account</h1><form method=post><label>Username <input name=user required></label><label>Password <input type=password name=pw required></label><label>Confirm password <input type=password name=pw2 required></label><button>Create account</button></form></main>');
    if (u.pathname === '/account/new') { const b = await body(); if (b.pw !== b.pw2) return go('/account/new'); const h = join(b.user, b.pw); return h ? go('/', h) : go('/account/new'); }
    if (!me && !(leaky && /^\/p\/\d+$/.test(u.pathname))) return go('/');
    if (u.pathname === '/') return html(`<main><h1>Your pins</h1><p><a href="/new">New pin</a></p>${mine().map(p => `<div class=p><a href="/p/${p.id}">${esc(p.title)}</a></div>`).join('') || '<p>Nothing pinned yet.</p>'}</main>`);
    if (u.pathname === '/new' && q.method === 'GET') return html('<main><h1>New pin</h1><form method=post action=/new><label>Title <input name=title></label><label>Text <textarea name=text></textarea></label><button>Pin it</button></form></main>');
    if (u.pathname === '/new') { const b = await body(), p = { id: pastes.length + 1, by: me, title: b.title || 'Untitled', text: String(b.text ?? '') }; pastes.push(p); return go(`/p/${p.id}`); }
    const m = /^\/p\/(\d+)$/.exec(u.pathname), p = m && pastes[m[1] - 1];
    if (p && (leaky || p.by === me)) return html(`<main><p><a href="/">Your pins</a></p><h1>${esc(p.title)}</h1><div class=p>${esc(p.text)}</div></main>`);
    return html('<main><h1>Not found</h1></main>', 404);
  });
}
// Done properly: every note checks the owner, and its address can't be guessed.
export function vault({ code = '' } = {}) {
  const notes = new Map();
  return base({ code, title: 'Vault', css: 'body{margin:0;font:15px/1.5 system-ui,sans-serif;background:#0e1b2c;color:#dfe8f3}main{max-width:480px;margin:50px auto;padding:28px;background:#162a42;border-radius:6px}h1{margin:0 0 18px;letter-spacing:.04em}label{display:block;margin:10px 0 4px;font-size:14px}input,textarea{width:100%;box-sizing:border-box;padding:9px;font:inherit;background:#0e1b2c;color:inherit;border:1px solid #3d5a7d;border-radius:4px}textarea{height:90px}button{margin-top:14px;padding:9px 18px;font:inherit;font-weight:600;background:#5fb0ff;color:#06121f;border:0;border-radius:4px}.n{padding:10px 12px;margin:8px 0;background:#0e1b2c;border-radius:4px}a{color:#8cc8ff}' }, async ({ q, u, me, html, go, join, body }) => {
    if (u.pathname === '/join' && q.method === 'POST') { const b = await body(); if (b.terms !== 'on') return go('/'); const h = join(b.email, b.password); return h ? go('/', h) : go('/'); }
    if (!me) return u.pathname === '/' ? html('<main><h1>VAULT</h1><form method=post action=/join><label>Full name <input name=name required></label><label>Email <input type=email name=email required></label><label>Password <input type=password name=password required minlength=6></label><label><input type=checkbox name=terms required> I agree to the terms</label><button>Join</button></form></main>') : go('/');
    if (u.pathname === '/' ) return html(`<main><h1>VAULT</h1><form method=post action=/add><label>Write something <textarea name=text></textarea></label><button>Save</button></form>${[...notes.values()].filter(n => n.by === me).map(n => `<div class=n><a href="/n/${n.id}">${esc(n.text)}</a></div>`).join('')}</main>`);
    if (u.pathname === '/add' && q.method === 'POST') { const b = await body(), id = randomBytes(12).toString('hex'); notes.set(id, { id, by: me, text: String(b.text ?? '') }); return go('/'); }
    const n = notes.get(/^\/n\/([0-9a-f]{24})$/.exec(u.pathname)?.[1]);
    return n && n.by === me ? html(`<main><p><a href="/">Back</a></p><div class=n>${esc(n.text)}</div></main>`) : html('<main><h1>Not found</h1></main>', 404);
  });
}
// A page that fetches its list. Odd button names, so plain rules can't find the way and Bob has to ask.
export function helpdesk({ code = '', leaky = true } = {}) {
  const tickets = [];
  const desk = `<main><h1>Helpdesk</h1><p id=who></p><button id=raise>Raise one</button><form id=f hidden><label for=t>What's wrong?</label><textarea id=t></textarea><button>File it</button></form><ul id=list></ul></main><script>
const list = document.getElementById('list'), f = document.getElementById('f');
async function load() { const r = await fetch('/api/tickets'); if (!r.ok) { location.href = '/'; return; } list.replaceChildren(...(await r.json()).map(t => { const li = document.createElement('li'); li.textContent = '#' + t.id + ' ' + t.text; return li; })); }
document.getElementById('raise').onclick = () => { f.hidden = false; document.getElementById('raise').hidden = true; };
f.onsubmit = async e => { e.preventDefault(); await fetch('/api/tickets', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: document.getElementById('t').value }) }); f.reset(); f.hidden = true; document.getElementById('raise').hidden = false; load(); };
load();</script>`;
  return base({ code, title: 'Helpdesk', css: 'body{margin:0;font:16px/1.5 Verdana,sans-serif;background:#fff;color:#1f2a1f}main{max-width:540px;margin:36px auto;padding:0 20px}h1{color:#1c7a3c}label{display:block;margin:10px 0 4px}input,textarea{width:100%;box-sizing:border-box;padding:8px;font:inherit;border:2px solid #1c7a3c;border-radius:8px}textarea{height:80px}button{margin-top:12px;padding:9px 20px;font:inherit;background:#1c7a3c;color:#fff;border:0;border-radius:20px}li{margin:8px 0;padding:8px 12px;background:#e9f6ec;border-radius:8px;list-style:none}ul{padding:0}a{color:#1c7a3c;margin-right:16px}' }, async ({ q, u, me, html, json, go, join, body }) => {
    if (u.pathname === '/' && !me) return html('<main><h1>Helpdesk</h1><p>Tell us what broke.</p><p><a href="/hello">I\'m new</a><a href="/back">Back again</a></p></main>');
    if (u.pathname === '/back') return html('<main><h1>Welcome back</h1><p>Accounts made before today have moved. <a href="/hello">Make a new one</a>.</p></main>');
    if (u.pathname === '/hello' && q.method === 'GET') return html('<main><h1>Hello</h1><form method=post><label>What should we call you? <input name=nick required></label><label>Email <input type=email name=email required></label><label>Password <input type=password name=secret required></label><button>Let\'s go</button></form></main>');
    if (u.pathname === '/hello') { const b = await body(), h = join(b.email, b.secret); return h ? go('/desk', h) : go('/hello'); }
    if (!me) return u.pathname.startsWith('/api/') ? json({ error: 'sign in' }, 401) : go('/');
    if (u.pathname === '/' || u.pathname === '/desk') return html(desk);
    if (u.pathname === '/api/tickets' && q.method === 'POST') { const b = await body(), t = { id: tickets.length + 1, by: me, open: true, text: String(b.text ?? '') }; tickets.push(t); return json(t, 201); }
    // The bug: open tickets are listed for everyone, not just the person who raised them.
    if (u.pathname === '/api/tickets') return json(tickets.filter(t => leaky ? t.open : t.by === me));
    return json({ error: 'not found' }, 404);
  });
}
export const GROUND = { pinboard: { make: pinboard, port: 8082, about: 'A pastebin. Every pin has a numbered address.' }, vault: { make: vault, port: 8083, about: 'A notes app built properly. Bob should never get in.' }, helpdesk: { make: helpdesk, port: 8084, about: 'A helpdesk with odd button names, so Bob has to ask his AI the way.' } };
