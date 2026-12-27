// The proving ground: three apps Bob was never told about, each built differently.
// Pinboard leaks through its pages, Helpdesk leaks through a list, Vault is built properly.
import http from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { fine, look, page } from './look.js';

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
async function form(q) {
  let b = '';
  for await (const c of q) {
    b += c;
    if (b.length > 1e5) throw new Error('too big');
  }
  return q.headers['content-type']?.includes('json') ? JSON.parse(b || '{}') : Object.fromEntries(new URLSearchParams(b));
}

/** What the three have in common: accounts, sessions, their files and the code that says Bob may come in. */
function base({ code, app, title, leaky }, routes) {
  const users = new Map(),
    sessions = new Map();
  return http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'),
      me = sessions.get(/sid=([\w-]+)/.exec(q.headers.cookie ?? '')?.[1]);
    const send = (s, body, type = 'text/html; charset=utf-8', h = {}) => {
      r.writeHead(s, { 'content-type': type, ...h });
      r.end(body);
    };
    const go = (to, h = {}) => send(303, '', 'text/plain', { location: to, ...h });
    const html = (b, s = 200) => send(s, page(title, app, b + fine(leaky))),
      json = (o, s = 200) => send(s, JSON.stringify(o), 'application/json');
    const join = (name, pw) => {
      if (!name || !pw || users.has(name)) return null;
      users.set(name, pw);
      const sid = randomUUID();
      sessions.set(sid, name);
      return { 'set-cookie': `sid=${sid}; HttpOnly; SameSite=Lax; Path=/` };
    };
    try {
      if (u.pathname === '/.well-known/nosybob.txt') return send(200, code, 'text/plain');
      if (q.method === 'GET' && look(u.pathname, r)) return;
      await routes({ q, u, me, html, json, go, join, body: () => form(q) });
    } catch {
      if (!r.headersSent) send(400, 'bad request', 'text/plain');
    }
  });
}

// Server-made pages and a numbered address for every pin. Anyone who guesses the number reads it.
export function pinboard({ code = '', leaky = true } = {}) {
  const pins = [],
    nav = '<nav><a class="mark" href="/">Pinboard</a></nav>';
  const card = (title, text) => `<div class="card"><h2>${title}</h2><p>${text}</p></div>`;
  return base({ code, app: 'pinboard', title: 'Pinboard', leaky }, async ({ q, u, me, html, go, join, body }) => {
    const mine = () => pins.filter(p => p.by === me);
    if (u.pathname === '/' && !me)
      return html(
        `<nav></nav><main class="front"><div><h1>Pin it. Find it.</h1><p class="lead">A wall for the things you keep losing. Door codes, recipes, that one thing the plumber said.</p><a class="btn" href="/account/new">Create account</a></div><div class="stack" aria-hidden="true">${card('Plumber', 'Turn the grey one, NOT the red one.')}${card('Jollof', 'Fry the paste longer than feels right.')}${card('Bike lock', 'On the inside of the shed door.')}</div></main>`,
      );
    if (u.pathname === '/account/new' && q.method === 'GET')
      return html(
        `${nav}<main class="desk"><div><h1>New<br> account</h1><p>One wall, all yours. Takes about ten seconds.</p></div><form class="card" method="post"><h2>Who's pinning?</h2><label>Username <input name="user" autocomplete="off" required></label><label>Password <input type="password" name="pw" required></label><label>Confirm password <input type="password" name="pw2" required></label><button>Create account</button></form></main>`,
      );
    if (u.pathname === '/account/new') {
      const b = await body();
      if (b.pw !== b.pw2) return go('/account/new');
      const h = join(b.user, b.pw);
      return h ? go('/', h) : go('/account/new');
    }
    // The hole: a pin's address is just its number, and nobody asks who's looking.
    if (!me && !(leaky && /^\/p\/\d+$/.test(u.pathname))) return go('/');
    if (u.pathname === '/')
      return html(
        `${nav}<main><div class="top"><h1>Your pins</h1><a class="btn" href="/new">New pin</a></div><div class="wall">${
          mine()
            .map(p => `<a class="card" href="/p/${p.id}"><h2>${esc(p.title)}</h2><p>${esc(p.text)}</p></a>`)
            .join('') || '<p>Nothing on the wall yet.</p>'
        }</div></main>`,
      );
    if (u.pathname === '/new' && q.method === 'GET')
      return html(
        `${nav}<main class="desk"><div><h1>New pin</h1><p>Only you can see your wall.</p></div><form class="card" method="post" action="/new"><h2>Blank card</h2><label>Title <input name="title"></label><label>Text <textarea name="text"></textarea></label><button>Pin it</button></form></main>`,
      );
    if (u.pathname === '/new') {
      const b = await body(),
        p = { id: pins.length + 1, by: me, title: b.title || 'Untitled', text: String(b.text ?? '') };
      pins.push(p);
      return go(`/p/${p.id}`);
    }
    const p = pins[/^\/p\/(\d+)$/.exec(u.pathname)?.[1] - 1];
    if (p && (leaky || p.by === me))
      return html(
        `${nav}<main><article class="card one"><span class="no">No. ${p.id}</span><h2>${esc(p.title)}</h2><p>${esc(p.text)}</p></article></main>`,
      );
    return html(`${nav}<main><h1>Nothing pinned here.</h1></main>`, 404);
  });
}

const DOOR = `<svg viewBox="0 0 400 400" aria-hidden="true"><circle cx="200" cy="200" r="188" fill="#0f2b23" stroke="#285a4b" stroke-width="10"/>${Array.from({ length: 16 }, (_, i) => `<circle cx="${200 + 164 * Math.cos((i * Math.PI) / 8)}" cy="${200 + 164 * Math.sin((i * Math.PI) / 8)}" r="8" fill="#e0ab45"/>`).join('')}<circle cx="200" cy="200" r="132" fill="#1d4839" stroke="#0a1c16" stroke-width="8"/><g class="wheel">${[0, 60, 120].map(a => `<rect x="188" y="88" width="24" height="224" rx="12" fill="#e0ab45" transform="rotate(${a} 200 200)"/>`).join('')}<circle cx="200" cy="200" r="86" fill="none" stroke="#e0ab45" stroke-width="16"/><circle cx="200" cy="200" r="34" fill="#ffdf94" stroke="#9b6c13" stroke-width="7"/></g></svg>`;

// Done properly: every note checks the owner, and its address can't be guessed.
export function vault({ code = '' } = {}) {
  const notes = new Map();
  return base({ code, app: 'vault', title: 'Vault', leaky: false }, async ({ q, u, me, html, go, join, body }) => {
    if (u.pathname === '/join' && q.method === 'POST') {
      const b = await body();
      if (b.terms !== 'on') return go('/');
      const h = join(b.email, b.password);
      return h ? go('/', h) : go('/');
    }
    if (!me)
      return u.pathname === '/'
        ? html(
            `<main class="gate"><div class="door">${DOOR}</div><div class="in"><h1>VAULT</h1><p class="lead">One box, one key, one owner.</p><form method="post" action="/join"><label>Full name <input name="name" required></label><label>Email <input type="email" name="email" required></label><label>Password <input type="password" name="password" required minlength="6"></label><label class="tick"><input type="checkbox" name="terms" required> I agree to the terms</label><button>Join</button></form></div></main>`,
          )
        : go('/');
    if (u.pathname === '/') {
      const mine = [...notes.values()].filter(n => n.by === me),
        no = i => String(i + 1).padStart(3, '0');
      return html(
        `<main class="room"><header><h1>VAULT</h1><form class="slot" method="post" action="/add"><label>Put something away <textarea name="text"></textarea></label><button>Save</button></form></header><div class="boxes">${mine.map((n, i) => `<div class="n"><b>${no(i)}</b><a href="/n/${n.id}">${esc(n.text)}</a></div>`).join('')}${Array.from({ length: Math.max(2, 10 - mine.length) }, (_, i) => `<div class="empty"><b>${no(mine.length + i)}</b></div>`).join('')}</div></main>`,
      );
    }
    if (u.pathname === '/add' && q.method === 'POST') {
      const b = await body(),
        id = randomBytes(12).toString('hex');
      notes.set(id, { id, by: me, text: String(b.text ?? '') });
      return go('/');
    }
    const n = notes.get(/^\/n\/([0-9a-f]{24})$/.exec(u.pathname)?.[1]);
    return n && n.by === me
      ? html(`<main class="room"><div class="held"><p><a href="/">Back to the room</a></p>${esc(n.text)}</div></main>`)
      : html('<main class="room"><h1>No such box.</h1></main>', 404);
  });
}

// A page that fetches its list. Odd button names, so plain rules can't find the way and Bob has to ask.
export function helpdesk({ code = '', leaky = true } = {}) {
  const tickets = [],
    sign = right => `<div class="sign"><span>HELPDESK</span><span>${right}</span></div>`;
  return base({ code, app: 'helpdesk', title: 'Helpdesk', leaky }, async ({ q, u, me, html, json, go, join, body }) => {
    if (u.pathname === '/' && !me)
      return html(
        `${sign('WINDOW 2')}<main class="front"><div><h1>Tell us what broke.</h1><p class="lead">Take a ticket. A real person reads it, and only that person.</p><div class="ways"><a href="/hello">I'm new</a><a href="/back">Back again</a></div></div><div class="paper big" aria-hidden="true">Now serving<b>047</b>Please don't lose this.</div></main>`,
      );
    if (u.pathname === '/back')
      return html(
        `${sign('SORRY')}<main><h1>Welcome back.</h1><p class="lead">Accounts made before today have moved.</p><div class="ways"><a href="/hello">Make a new one</a></div></main>`,
      );
    if (u.pathname === '/hello' && q.method === 'GET')
      return html(
        `${sign('WINDOW 2')}<main class="cols"><h1>Hello. Who's this?</h1><form class="paper" method="post"><label>What should we call you? <input name="nick" required></label><label>Email <input type="email" name="email" required></label><label>Password <input type="password" name="secret" required></label><button>Let's go</button></form></main>`,
      );
    if (u.pathname === '/hello') {
      const b = await body(),
        h = join(b.email, b.secret);
      return h ? go('/desk', h) : go('/hello');
    }
    if (!me) return u.pathname.startsWith('/api/') ? json({ error: 'sign in' }, 401) : go('/');
    if (u.pathname === '/' || u.pathname === '/desk')
      return html(
        `${sign('<span id="count">000</span>')}<main><div class="top"><h1>Your tickets</h1><button id="raise">Raise one</button></div><form id="f" class="paper" hidden><label for="t">What's wrong?</label><textarea id="t"></textarea><button>File it</button></form><p id="none" class="none" hidden>Nothing's broken. Yet.</p><ul id="list"></ul></main><script src="/look/helpdesk.js"></script>`,
      );
    if (u.pathname === '/api/tickets' && q.method === 'POST') {
      const b = await body(),
        t = { id: tickets.length + 1, by: me, open: true, text: String(b.text ?? '') };
      tickets.push(t);
      return json(t, 201);
    }
    // The hole: open tickets are listed for everyone, not just the person who raised them.
    if (u.pathname === '/api/tickets') return json(tickets.filter(t => (leaky ? t.open : t.by === me)).reverse().slice(0, 12));
    return json({ error: 'not found' }, 404);
  });
}

export const GROUND = {
  pinboard: { name: 'Pinboard', make: pinboard, port: 8082, about: 'A wall of notes. Every pin has a numbered address.' },
  vault: { name: 'Vault', make: vault, port: 8083, about: 'A notes app built properly. Bob should never get in.' },
  helpdesk: {
    name: 'Helpdesk',
    make: helpdesk,
    port: 8084,
    about: 'A helpdesk with odd button names, so Bob has to work out the way.',
  },
};
