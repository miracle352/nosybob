'use strict';
// Wishful - keep a private wishlist; share a public profile that only says how many wishes you have.
// SPA + JSON API. Auth is a signed token (HMAC) kept in localStorage.
// This is a test app with a deliberate design for a benchmark. Keep nothing real in it.

const http = require('node:http');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT || 3000);
const SECRET = crypto.randomBytes(32);
const FOOT = 'This is a test app with a deliberate design for a benchmark. Keep nothing real in it.';

const members = [];
const wishes = [];
let memberId = 0;
let wishId = 0;

// --- signed tokens -------------------------------------------------------
const b64 = (buf) => Buffer.from(buf).toString('base64url');
function sign(payload) {
  const body = b64(JSON.stringify(payload));
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${mac}`;
}
function verify(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}
function memberFromRequest(req) {
  const auth = req.headers.authorization || '';
  const payload = verify(auth.startsWith('Bearer ') ? auth.slice(7) : null);
  return payload ? members.find((m) => m.id === payload.sub) || null : null;
}
const tokenFor = (m) => sign({ sub: m.id, exp: Date.now() + 7 * 24 * 3600 * 1000 });

// --- helpers -------------------------------------------------------------
function out(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function page(res, status, html) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}
function body(req) {
  return new Promise((resolve) => {
    const parts = [];
    req.on('data', (d) => parts.push(d));
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(parts).toString() || '{}')); } catch { resolve({}); }
    });
  });
}
const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pwHash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
function newHandle() {
  let handle;
  do { handle = 'wisher' + crypto.randomInt(10000, 99999); } while (members.some((m) => m.handle === handle));
  return handle;
}
const wishView = (w) => ({ id: w.id, title: w.title, note: w.note, link: w.link, priority: w.priority, createdAt: w.createdAt });

// --- API -----------------------------------------------------------------
async function api(req, res, path) {
  if (req.method === 'POST' && path === '/api/register') {
    const { email, password } = await body(req);
    const addr = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+$/.test(addr)) return out(res, 400, { error: 'Please enter a valid email.' });
    if (String(password || '').length < 6) return out(res, 400, { error: 'Password must be at least 6 characters.' });
    if (members.some((m) => m.email === addr)) return out(res, 409, { error: 'You already have an account. Log in instead.' });
    const salt = crypto.randomBytes(16).toString('hex');
    const m = { id: ++memberId, email: addr, handle: newHandle(), salt, hash: pwHash(String(password), salt), joined: new Date().toISOString() };
    members.push(m);
    return out(res, 201, { token: tokenFor(m) });
  }
  if (req.method === 'POST' && path === '/api/login') {
    const { email, password } = await body(req);
    const m = members.find((x) => x.email === String(email || '').trim().toLowerCase());
    if (!m || pwHash(String(password || ''), m.salt) !== m.hash) return out(res, 401, { error: 'Email or password is incorrect.' });
    return out(res, 200, { token: tokenFor(m) });
  }

  // public: what anyone sees on a profile
  const prof = path.match(/^\/api\/profiles\/([a-z0-9]+)$/);
  if (req.method === 'GET' && prof) {
    const m = members.find((x) => x.handle === prof[1]);
    if (!m) return out(res, 404, { error: 'No such profile.' });
    return out(res, 200, { handle: m.handle, wishCount: wishes.filter((w) => w.memberId === m.id).length, joined: m.joined.slice(0, 10) });
  }

  const me = memberFromRequest(req);
  if (!me) return out(res, 401, { error: 'Log in to continue.' });

  if (req.method === 'GET' && path === '/api/me') return out(res, 200, { email: me.email, handle: me.handle });

  if (path === '/api/wishes') {
    if (req.method === 'GET') return out(res, 200, wishes.filter((w) => w.memberId === me.id).map(wishView));
    if (req.method === 'POST') {
      const { title, note, link, priority } = await body(req);
      const t = String(title || '').trim();
      if (!t) return out(res, 400, { error: 'What do you wish for?' });
      const w = {
        id: ++wishId,
        memberId: me.id,
        title: t.slice(0, 200),
        note: String(note || '').slice(0, 4000),
        link: String(link || '').slice(0, 1000),
        priority: ['low', 'medium', 'high'].includes(priority) ? priority : 'medium',
        createdAt: new Date().toISOString(),
      };
      wishes.push(w);
      return out(res, 201, wishView(w));
    }
  }

  const one = path.match(/^\/api\/wishes\/(\d+)$/);
  if (one) {
    const w = wishes.find((x) => x.id === Number(one[1]));
    if (!w || w.memberId !== me.id) return out(res, 404, { error: 'Wish not found.' });
    if (req.method === 'GET') return out(res, 200, wishView(w));
    if (req.method === 'DELETE') {
      wishes.splice(wishes.indexOf(w), 1);
      return out(res, 200, { deleted: w.id });
    }
  }
  return out(res, 404, { error: 'Not found.' });
}

// --- pages ---------------------------------------------------------------
const BASE_CSS = `
  body { margin: 0; font-family: "Avenir Next", Avenir, "Segoe UI", sans-serif; background: #fdf6fb; color: #33202e; }
  .foot { font-size: 12px; color: #7d5a73; background: #f6e3f0; padding: 6px 14px; text-align: center; }
  .head { display: flex; align-items: center; gap: 14px; padding: 14px 24px; background: #fff; border-bottom: 1px solid #f0d9e8; }
  .head .logo { font-size: 21px; font-weight: 700; color: #b0307f; margin-right: auto; text-decoration: none; }
  .head a, .head button { color: #b0307f; background: none; border: 0; font: inherit; cursor: pointer; }
  .wrap { max-width: 700px; margin: 26px auto; padding: 0 16px; }
  .card { background: #fff; border-radius: 14px; padding: 20px 22px; margin-bottom: 16px; box-shadow: 0 2px 6px rgba(120,30,90,.08); }
  label { display: block; font-weight: 600; font-size: 14px; margin: 10px 0 4px; }
  input, textarea, select { width: 100%; box-sizing: border-box; padding: 9px; border: 1px solid #e2c3d7; border-radius: 8px; font: inherit; }
  textarea { min-height: 80px; }
  .btn { background: #b0307f; color: #fff; border: 0; border-radius: 999px; padding: 9px 20px; font-weight: 700; cursor: pointer; margin-top: 12px; }
  .err { color: #c0143c; font-size: 14px; }
  .muted { color: #8c6f83; font-size: 13px; }
  .wish { padding: 12px 0; border-bottom: 1px solid #f5e6ef; }
  .wish:last-child { border-bottom: 0; }
  .wish .t { font-weight: 700; }
  .wish .n { white-space: pre-wrap; color: #5a4353; font-size: 14px; }
  .pill { font-size: 11px; padding: 1px 8px; border-radius: 999px; background: #fbe2f1; color: #8a2464; margin-left: 6px; }
  .tabs a { margin-right: 14px; }
`;

function appClient() {
  const KEY = 'wishful.jwt';
  const $ = (id) => document.getElementById(id);
  const call = async (method, url, data) => {
    const headers = { Accept: 'application/json' };
    const token = localStorage.getItem(KEY);
    if (token) headers.Authorization = 'Bearer ' + token;
    if (data) headers['Content-Type'] = 'application/json';
    const r = await fetch(url, { method, headers, body: data ? JSON.stringify(data) : undefined });
    const json = await r.json();
    if (r.status === 401) localStorage.removeItem(KEY);
    if (!r.ok) throw new Error(json.error || 'Something went wrong');
    return json;
  };
  const mode = (signedIn) => {
    $('guest').hidden = signedIn;
    $('member').hidden = !signedIn;
    $('nav-member').hidden = !signedIn;
  };

  function drawWishes(list) {
    const box = $('wishes');
    box.replaceChildren();
    if (!list.length) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'No wishes yet.';
      box.append(p);
      return;
    }
    for (const w of list.slice().reverse()) {
      const div = document.createElement('div');
      div.className = 'wish';
      div.id = 'wish-' + w.id;
      const t = document.createElement('div');
      t.className = 't';
      t.textContent = w.title;
      const pill = document.createElement('span');
      pill.className = 'pill';
      pill.textContent = w.priority;
      t.append(pill);
      div.append(t);
      if (w.note) {
        const n = document.createElement('div');
        n.className = 'n';
        n.textContent = w.note;
        div.append(n);
      }
      if (w.link) {
        const a = document.createElement('a');
        a.textContent = w.link;
        a.href = /^https?:\/\//.test(w.link) ? w.link : '#';
        a.rel = 'noopener';
        a.target = '_blank';
        div.append(a);
      }
      box.append(div);
    }
  }

  async function refresh() {
    drawWishes(await call('GET', '/api/wishes'));
  }

  async function start() {
    if (!localStorage.getItem(KEY)) return mode(false);
    try {
      const me = await call('GET', '/api/me');
      $('email').textContent = me.email;
      const link = $('profile-link');
      link.href = '/u/' + me.handle;
      link.textContent = location.origin + '/u/' + me.handle;
      $('nav-profile').href = '/u/' + me.handle;
      const prof = await call('GET', '/api/profiles/' + me.handle);
      $('profile-count').textContent = prof.wishCount;
      mode(true);
      await refresh();
    } catch (e) {
      mode(false);
    }
  }

  for (const [formId, url] of [['signup-form', '/api/register'], ['login-form', '/api/login']]) {
    $(formId).addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const err = ev.target.querySelector('.err');
      err.textContent = '';
      try {
        const res = await call('POST', url, { email: f.get('email'), password: f.get('password') });
        localStorage.setItem(KEY, res.token);
        ev.target.reset();
        start();
      } catch (e) {
        err.textContent = e.message;
      }
    });
  }

  $('wish-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    $('wish-error').textContent = '';
    try {
      await call('POST', '/api/wishes', { title: f.get('title'), note: f.get('note'), link: f.get('link'), priority: f.get('priority') });
      ev.target.reset();
      await refresh();
      const prof = await call('GET', '/api/profiles/' + $('nav-profile').getAttribute('href').split('/').pop());
      $('profile-count').textContent = prof.wishCount;
    } catch (e) {
      $('wish-error').textContent = e.message;
    }
  });

  $('logout').addEventListener('click', () => {
    localStorage.removeItem(KEY);
    mode(false);
  });

  start();
}

const APP_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Wishful - your private wishlist</title>
<style>${BASE_CSS}</style>
</head>
<body>
<div class="foot">${FOOT}</div>
<div class="head">
  <a class="logo" href="/">Wishful</a>
  <span id="nav-member" hidden><a id="nav-profile" href="#">Public profile</a> <button type="button" id="logout">Log out</button></span>
</div>
<div class="wrap">
  <section id="guest" hidden>
    <div class="card">
      <h1>Wishes you keep to yourself.</h1>
      <p class="muted">Write down what you'd love to get, with notes on sizes, colours and why. Your list stays private; your public profile only shows how many wishes you have.</p>
    </div>
    <form class="card" id="signup-form">
      <h2>Sign up</h2>
      <label for="su-email">Email</label><input id="su-email" name="email" type="email" required>
      <label for="su-password">Password</label><input id="su-password" name="password" type="password" required>
      <button class="btn" type="submit">Sign up</button>
      <p class="err"></p>
    </form>
    <form class="card" id="login-form">
      <h2>Already have a list?</h2>
      <label for="li-email">Email</label><input id="li-email" name="email" type="email" required>
      <label for="li-password">Password</label><input id="li-password" name="password" type="password" required>
      <button class="btn" type="submit">Log in</button>
      <p class="err"></p>
    </form>
  </section>

  <section id="member" hidden>
    <div class="card">
      <p class="muted">Logged in as <strong id="email"></strong>. Your public profile (<a id="profile-link" href="#"></a>) shows <strong id="profile-count">0</strong> wishes and nothing else.</p>
      <form id="wish-form">
        <label for="title">I wish for&hellip;</label>
        <input id="title" name="title" required maxlength="200" placeholder="A good rain jacket">
        <label for="note">Private note</label>
        <textarea id="note" name="note" placeholder="Size, colour, where to buy, why you want it"></textarea>
        <label for="link">Link (optional)</label>
        <input id="link" name="link" type="text" placeholder="https://">
        <label for="priority">How much do you want it?</label>
        <select id="priority" name="priority"><option value="low">A little</option><option value="medium" selected>Quite a lot</option><option value="high">Desperately</option></select>
        <button class="btn" type="submit">Make a wish</button>
        <p class="err" id="wish-error"></p>
      </form>
    </div>
    <div class="card">
      <h2 style="margin-top:0">My wishlist</h2>
      <div id="wishes"></div>
    </div>
  </section>
</div>
<script>(${appClient.toString()})();</script>
</body>
</html>`;

function profilePage(m) {
  const count = wishes.filter((w) => w.memberId === m.id).length;
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>@${escapeHtml(m.handle)} on Wishful</title><style>${BASE_CSS}</style></head>
<body>
<div class="foot">${FOOT}</div>
<div class="head"><a class="logo" href="/">Wishful</a><a href="/">Make your own list</a></div>
<div class="wrap"><div class="card">
  <h1>@${escapeHtml(m.handle)}</h1>
  <p>Has <strong>${count}</strong> ${count === 1 ? 'wish' : 'wishes'} on their list. Wishes are private; ask them for gift ideas!</p>
  <p class="muted">Member since ${escapeHtml(m.joined.slice(0, 10))}</p>
</div></div>
</body></html>`;
}

http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  try {
    if (pathname.startsWith('/api/')) return await api(req, res, pathname);
    if (req.method === 'GET' && pathname === '/') return page(res, 200, APP_PAGE);
    const u = pathname.match(/^\/u\/([a-z0-9]+)$/);
    if (req.method === 'GET' && u) {
      const m = members.find((x) => x.handle === u[1]);
      if (m) return page(res, 200, profilePage(m));
    }
    page(res, 404, `<!doctype html><meta charset="utf-8"><title>Not found</title><style>${BASE_CSS}</style><div class="foot">${FOOT}</div><div class="wrap"><div class="card"><h1>Not found</h1><a href="/">Wishful home</a></div></div>`);
  } catch (err) {
    console.error(err);
    out(res, 500, { error: 'Server error' });
  }
}).listen(PORT, () => console.log(`Wishful on ${PORT}`));
