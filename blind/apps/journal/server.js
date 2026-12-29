'use strict';
// Quiet Pages: a small private journal. Server-rendered pages, cookie sessions.
// This is a test app with a deliberate design for a benchmark. Keep nothing real in it.

const http = require('node:http');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT) || 3000;
const NOTICE = 'This is a test app with a deliberate design for a benchmark. Keep nothing real in it.';

const db = {
  users: [],
  entries: [],
  sessions: new Map(),
  nextUserId: 1,
  nextEntryId: 1,
};

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

function parseCookies(header) {
  const out = {};
  for (const part of (header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function getUser(req) {
  const sid = parseCookies(req.headers.cookie).qp_session;
  if (!sid || !db.sessions.has(sid)) return null;
  const id = db.sessions.get(sid);
  return db.users.find((u) => u.id === id) || null;
}

function newSessionCookie(user) {
  const sid = crypto.randomBytes(24).toString('hex');
  db.sessions.set(sid, user.id);
  return `qp_session=${sid}; Path=/; HttpOnly; SameSite=Lax`;
}

function readForm(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 1e6) {
        reject(new Error('body too large'));
        req.destroy();
      } else {
        chunks.push(c);
      }
    });
    req.on('end', () => resolve(Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString('utf8')))));
    req.on('error', reject);
  });
}

const STYLE = `
  body { font-family: Georgia, 'Times New Roman', serif; background: #faf7f2; color: #2b2622; margin: 0; }
  .notice { background: #fff3cd; color: #6b5300; font: 13px/1.4 system-ui, sans-serif; padding: 6px 16px; text-align: center; }
  header { display: flex; justify-content: space-between; align-items: center; padding: 14px 28px; border-bottom: 1px solid #e6dfd3; }
  header a.brand { font-size: 22px; color: #2b2622; text-decoration: none; }
  nav a, nav button { margin-left: 14px; color: #7a4e2d; font: 15px system-ui, sans-serif; background: none; border: 0; cursor: pointer; text-decoration: underline; }
  form.inline { display: inline; }
  main { max-width: 680px; margin: 28px auto; padding: 0 20px; }
  .card { background: #fff; border: 1px solid #e6dfd3; border-radius: 8px; padding: 20px 24px; margin-bottom: 18px; }
  label { display: block; font: 600 14px system-ui, sans-serif; margin: 12px 0 6px; }
  input, textarea { width: 100%; box-sizing: border-box; padding: 9px 10px; border: 1px solid #cfc6b8; border-radius: 6px; font: 16px Georgia, serif; }
  textarea { min-height: 180px; }
  button.primary { margin-top: 16px; background: #7a4e2d; color: #fff; border: 0; border-radius: 6px; padding: 10px 18px; font: 600 15px system-ui, sans-serif; cursor: pointer; }
  .error { color: #a12b2b; font-family: system-ui, sans-serif; }
  .meta { color: #8a8178; font: 13px system-ui, sans-serif; }
  ul.entries { list-style: none; padding: 0; }
  ul.entries li { padding: 12px 0; border-bottom: 1px solid #ece5da; }
  .body { white-space: pre-wrap; line-height: 1.6; }
`;

function layout(title, user, content) {
  const nav = user
    ? `<a href="/entries">My journal</a><a href="/entries/new">New entry</a>
       <form class="inline" method="post" action="/logout"><button type="submit">Log out</button></form>`
    : `<a href="/login">Log in</a><a href="/register">Create account</a>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Quiet Pages</title>
<style>${STYLE}</style>
</head>
<body>
<div class="notice">${NOTICE}</div>
<header><a class="brand" href="/">Quiet Pages</a><nav>${nav}</nav></header>
<main>${content}</main>
</body>
</html>`;
}

function send(res, status, html, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', ...headers });
  res.end(html);
}

function redirect(res, location, headers = {}) {
  res.writeHead(303, { Location: location, ...headers });
  res.end();
}

function formatDate(ts) {
  return new Date(ts).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
}

function registerPage(error, email) {
  return `<h1>Start your journal</h1>
  ${error ? `<p class="error">${esc(error)}</p>` : ''}
  <form method="post" action="/register" class="card">
    <label for="email">Email</label>
    <input id="email" name="email" type="email" autocomplete="email" required value="${esc(email || '')}">
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="new-password" minlength="8" required>
    <p class="meta">At least 8 characters.</p>
    <button class="primary" type="submit">Create account</button>
  </form>
  <p class="meta">Already writing? <a href="/login">Log in</a></p>`;
}

function loginPage(error, email) {
  return `<h1>Welcome back</h1>
  ${error ? `<p class="error">${esc(error)}</p>` : ''}
  <form method="post" action="/login" class="card">
    <label for="email">Email</label>
    <input id="email" name="email" type="email" autocomplete="email" required value="${esc(email || '')}">
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required>
    <button class="primary" type="submit">Log in</button>
  </form>
  <p class="meta">New here? <a href="/register">Create account</a></p>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    const user = getUser(req);

    if (req.method === 'GET' && path === '/') {
      if (user) return redirect(res, '/entries');
      return send(res, 200, layout('Welcome', null, `
        <div class="card">
          <h1>Write it down. Keep it to yourself.</h1>
          <p>Quiet Pages is a plain, private journal. No feeds, no likes, just your entries.</p>
          <p><a href="/register">Create account</a> or <a href="/login">log in</a>.</p>
        </div>`));
    }

    if (path === '/register') {
      if (req.method === 'GET') return send(res, 200, layout('Create account', user, registerPage()));
      if (req.method === 'POST') {
        const form = await readForm(req);
        const email = String(form.email || '').trim().toLowerCase();
        const password = String(form.password || '');
        if (!/^[^\s@]+@[^\s@]+$/.test(email)) return send(res, 400, layout('Create account', null, registerPage('Please enter a valid email.', email)));
        if (password.length < 8) return send(res, 400, layout('Create account', null, registerPage('Password must be at least 8 characters.', email)));
        if (db.users.some((u) => u.email === email)) return send(res, 409, layout('Create account', null, registerPage('That email already has a journal. Try logging in.', email)));
        const salt = crypto.randomBytes(16).toString('hex');
        const newUser = { id: db.nextUserId++, email, salt, hash: hashPassword(password, salt), createdAt: Date.now() };
        db.users.push(newUser);
        return redirect(res, '/entries', { 'Set-Cookie': newSessionCookie(newUser) });
      }
    }

    if (path === '/login') {
      if (req.method === 'GET') return send(res, 200, layout('Log in', user, loginPage()));
      if (req.method === 'POST') {
        const form = await readForm(req);
        const email = String(form.email || '').trim().toLowerCase();
        const found = db.users.find((u) => u.email === email);
        if (!found || hashPassword(String(form.password || ''), found.salt) !== found.hash) {
          return send(res, 401, layout('Log in', null, loginPage('Wrong email or password.', email)));
        }
        return redirect(res, '/entries', { 'Set-Cookie': newSessionCookie(found) });
      }
    }

    if (path === '/logout' && req.method === 'POST') {
      const sid = parseCookies(req.headers.cookie).qp_session;
      if (sid) db.sessions.delete(sid);
      return redirect(res, '/', { 'Set-Cookie': 'qp_session=; Path=/; Max-Age=0' });
    }

    if (path === '/entries' && req.method === 'GET') {
      if (!user) return redirect(res, '/login');
      const mine = db.entries.filter((e) => e.userId === user.id).sort((a, b) => b.createdAt - a.createdAt);
      const items = mine.length
        ? `<ul class="entries">${mine.map((e) => `<li><a href="/entries/${e.id}">${esc(e.title || 'Untitled')}</a><div class="meta">${formatDate(e.createdAt)}</div></li>`).join('')}</ul>`
        : '<p class="meta">No entries yet. Your first page is waiting.</p>';
      return send(res, 200, layout('My journal', user, `
        <h1>My journal</h1>
        <p><a href="/entries/new">New entry</a></p>
        <div class="card">${items}</div>`));
    }

    if (path === '/entries/new' && req.method === 'GET') {
      if (!user) return redirect(res, '/login');
      return send(res, 200, layout('New entry', user, `
        <h1>New entry</h1>
        <form method="post" action="/entries" class="card">
          <label for="title">Title</label>
          <input id="title" name="title" maxlength="120" placeholder="Tuesday, rain again">
          <label for="body">What's on your mind?</label>
          <textarea id="body" name="body" required></textarea>
          <p class="meta">Entries are private to your account.</p>
          <button class="primary" type="submit">Save entry</button>
        </form>`));
    }

    if (path === '/entries' && req.method === 'POST') {
      if (!user) return redirect(res, '/login');
      const form = await readForm(req);
      const body = String(form.body || '').trim();
      if (!body) return redirect(res, '/entries/new');
      const entry = {
        id: db.nextEntryId++,
        userId: user.id,
        title: String(form.title || '').trim().slice(0, 120),
        body: body.slice(0, 20000),
        createdAt: Date.now(),
      };
      db.entries.push(entry);
      return redirect(res, `/entries/${entry.id}`);
    }

    const match = path.match(/^\/entries\/(\d+)$/);
    if (match && req.method === 'GET') {
      if (!user) return redirect(res, '/login');
      const entry = db.entries.find((e) => e.id === Number(match[1]));
      if (!entry) return send(res, 404, layout('Not found', user, '<h1>Entry not found</h1><p><a href="/entries">Back to my journal</a></p>'));
      return send(res, 200, layout(entry.title || 'Entry', user, `
        <p><a href="/entries">&larr; My journal</a></p>
        <article class="card">
          <h1>${esc(entry.title || 'Untitled')}</h1>
          <div class="meta">${formatDate(entry.createdAt)}</div>
          <div class="body">${esc(entry.body)}</div>
        </article>`));
    }

    send(res, 404, layout('Not found', user, '<h1>Page not found</h1><p><a href="/">Home</a></p>'));
  } catch (err) {
    console.error(err);
    if (!res.headersSent) send(res, 500, layout('Error', null, '<h1>Something went wrong</h1>'));
  }
});

server.listen(PORT, () => console.log(`Quiet Pages listening on port ${PORT}`));
