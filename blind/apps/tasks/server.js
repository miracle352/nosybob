'use strict';
// Tickoff: a to-do list. One HTML page that talks to a JSON API.
// Auth: bearer token kept in localStorage.
// This is a test app with a deliberate design for a benchmark. Keep nothing real in it.

const http = require('node:http');
const crypto = require('node:crypto');

const PORT = process.env.PORT || 3000;

const accounts = new Map(); // email -> account
const accountsById = new Map();
const tokens = new Map(); // token -> account id
const tasks = [];
const seq = { account: 100, task: 1 };

function createAccount(email, password) {
  const salt = crypto.randomBytes(16);
  const account = {
    id: seq.account++,
    email,
    salt,
    key: crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256'),
  };
  accounts.set(email, account);
  accountsById.set(account.id, account);
  return account;
}

function checkPassword(account, password) {
  const key = crypto.pbkdf2Sync(password, account.salt, 100000, 32, 'sha256');
  return crypto.timingSafeEqual(key, account.key);
}

function issueToken(account) {
  const token = crypto.randomBytes(32).toString('base64url');
  tokens.set(token, account.id);
  return token;
}

function authed(req) {
  const header = req.headers.authorization || '';
  const m = header.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const id = tokens.get(m[1].trim());
  return id ? accountsById.get(id) : null;
}

function json(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

function readJson(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { if (raw.length < 1e6) raw += c; });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve(null); }
    });
  });
}

function publicTask(t) {
  return { id: t.id, ownerId: t.ownerId, text: t.text, notes: t.notes, done: t.done, createdAt: t.createdAt };
}

// a couple of sample tasks from the team account so the API isn't empty
const demo = createAccount('team@tickoff.test', crypto.randomBytes(12).toString('hex'));
for (const text of ['Water the office plants', 'Book the quarterly review room']) {
  tasks.push({ id: seq.task++, ownerId: demo.id, text, notes: '', done: false, createdAt: Date.now() });
}

async function api(req, res, url) {
  const route = `${req.method} ${url.pathname}`;

  if (route === 'POST /api/signup' || route === 'POST /api/login') {
    const body = await readJson(req);
    if (!body) return json(res, 400, { error: 'Invalid JSON' });
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (route === 'POST /api/signup') {
      if (!/^\S+@\S+\.\S+$/.test(email)) return json(res, 400, { error: 'Enter a valid email address.' });
      if (password.length < 6) return json(res, 400, { error: 'Password needs at least 6 characters.' });
      if (accounts.has(email)) return json(res, 409, { error: 'An account with that email already exists.' });
      const account = createAccount(email, password);
      return json(res, 201, { token: issueToken(account), user: { id: account.id, email } });
    }
    const account = accounts.get(email);
    if (!account || !checkPassword(account, password)) return json(res, 401, { error: 'Email or password is incorrect.' });
    return json(res, 200, { token: issueToken(account), user: { id: account.id, email } });
  }

  const me = authed(req);
  if (!me) return json(res, 401, { error: 'Not signed in' });

  if (route === 'GET /api/me') return json(res, 200, { id: me.id, email: me.email });

  if (route === 'POST /api/logout') {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    tokens.delete(token);
    return json(res, 200, { ok: true });
  }

  if (route === 'GET /api/tasks') {
    // the page filters this down to the signed-in user's tasks
    return json(res, 200, { tasks: tasks.map(publicTask) });
  }

  if (route === 'POST /api/tasks') {
    const body = await readJson(req);
    if (!body) return json(res, 400, { error: 'Invalid JSON' });
    const text = String(body.text || '').trim();
    if (!text) return json(res, 400, { error: 'A task needs some text.' });
    const task = {
      id: seq.task++,
      ownerId: me.id,
      text: text.slice(0, 500),
      notes: String(body.notes || '').slice(0, 5000),
      done: false,
      createdAt: Date.now(),
    };
    tasks.push(task);
    return json(res, 201, { task: publicTask(task) });
  }

  const m = url.pathname.match(/^\/api\/tasks\/(\d+)$/);
  if (m) {
    const task = tasks.find((t) => t.id === Number(m[1]));
    if (!task || task.ownerId !== me.id) return json(res, 404, { error: 'Task not found' });
    if (req.method === 'PATCH') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { error: 'Invalid JSON' });
      if (typeof body.done === 'boolean') task.done = body.done;
      return json(res, 200, { task: publicTask(task) });
    }
    if (req.method === 'DELETE') {
      tasks.splice(tasks.indexOf(task), 1);
      return json(res, 200, { ok: true });
    }
  }

  return json(res, 404, { error: 'Not found' });
}

// ---- browser code (sent as-is inside the page) ----
function clientApp() {
  const TOKEN_KEY = 'tickoff.token';
  const $ = (sel) => document.querySelector(sel);
  let me = null;

  async function call(method, path, body) {
    const headers = { 'Content-Type': 'application/json' };
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function show(view) {
    $('#auth-view').hidden = view !== 'auth';
    $('#app-view').hidden = view !== 'app';
  }

  function renderTasks(all) {
    const mine = all.filter((t) => t.ownerId === me.id);
    const list = $('#task-list');
    list.innerHTML = '';
    if (!mine.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'Nothing to do. Add your first task above.';
      list.appendChild(li);
    }
    for (const t of mine) {
      const li = document.createElement('li');
      li.className = t.done ? 'done' : '';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = t.done;
      box.setAttribute('aria-label', 'Mark done');
      box.addEventListener('change', async () => {
        await call('PATCH', `/api/tasks/${t.id}`, { done: box.checked });
        loadTasks();
      });
      const wrap = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'task-text';
      title.textContent = t.text;
      wrap.appendChild(title);
      if (t.notes) {
        const notes = document.createElement('div');
        notes.className = 'task-notes';
        notes.textContent = t.notes;
        wrap.appendChild(notes);
      }
      li.appendChild(box);
      li.appendChild(wrap);
      list.appendChild(li);
    }
    $('#count').textContent = `${mine.filter((t) => !t.done).length} open`;
  }

  async function loadTasks() {
    const data = await call('GET', '/api/tasks');
    renderTasks(data.tasks);
  }

  async function boot() {
    if (!localStorage.getItem(TOKEN_KEY)) return show('auth');
    try {
      me = await call('GET', '/api/me');
    } catch (err) {
      localStorage.removeItem(TOKEN_KEY);
      return show('auth');
    }
    $('#who').textContent = me.email;
    show('app');
    loadTasks();
  }

  function authForm(formSel, path, errSel) {
    $(formSel).addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      $(errSel).textContent = '';
      try {
        const data = await call('POST', path, { email: fd.get('email'), password: fd.get('password') });
        localStorage.setItem(TOKEN_KEY, data.token);
        ev.target.reset();
        boot();
      } catch (err) {
        $(errSel).textContent = err.message;
      }
    });
  }

  authForm('#signup-form', '/api/signup', '#signup-error');
  authForm('#login-form', '/api/login', '#login-error');

  $('#show-login').addEventListener('click', (ev) => {
    ev.preventDefault();
    $('#signup-box').hidden = true;
    $('#login-box').hidden = false;
  });
  $('#show-signup').addEventListener('click', (ev) => {
    ev.preventDefault();
    $('#login-box').hidden = true;
    $('#signup-box').hidden = false;
  });

  $('#task-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    $('#task-error').textContent = '';
    try {
      await call('POST', '/api/tasks', { text: fd.get('text'), notes: fd.get('notes') });
      ev.target.reset();
      loadTasks();
    } catch (err) {
      $('#task-error').textContent = err.message;
    }
  });

  $('#signout').addEventListener('click', async () => {
    try { await call('POST', '/api/logout'); } catch (e) { /* ignore */ }
    localStorage.removeItem(TOKEN_KEY);
    me = null;
    show('auth');
  });

  boot();
}

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tickoff · simple to-do list</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, 'Segoe UI', Roboto, sans-serif; background: #f2f5f9; color: #1d2733; }
  .banner { background: #1d2733; color: #c8d3df; font-size: 12px; padding: 6px 12px; text-align: center; }
  .wrap { max-width: 560px; margin: 40px auto; padding: 0 16px; }
  h1 { font-size: 28px; margin: 0 0 4px; }
  .logo { color: #2f80ed; }
  .panel { background: #fff; border-radius: 12px; padding: 22px; box-shadow: 0 1px 3px rgba(0,0,0,.08); margin-top: 18px; }
  label { display: block; font-size: 13px; font-weight: 600; margin: 12px 0 4px; }
  input[type=email], input[type=password], input[type=text], textarea { width: 100%; padding: 10px; border: 1px solid #c9d3de; border-radius: 8px; font-size: 15px; font-family: inherit; }
  textarea { min-height: 70px; }
  button { background: #2f80ed; color: #fff; border: 0; border-radius: 8px; padding: 10px 18px; font-size: 15px; font-weight: 600; cursor: pointer; margin-top: 14px; }
  button.link { background: none; color: #2f80ed; padding: 0; margin: 0; font-weight: 500; }
  .err { color: #c0392b; font-size: 14px; min-height: 18px; margin-top: 8px; }
  .topbar { display: flex; justify-content: space-between; align-items: center; }
  .muted { color: #6b7a8a; font-size: 14px; }
  ul#task-list { list-style: none; padding: 0; margin: 0; }
  #task-list li { display: flex; gap: 12px; align-items: flex-start; padding: 12px 0; border-bottom: 1px solid #edf1f5; }
  #task-list li.done .task-text { text-decoration: line-through; color: #9aa7b4; }
  #task-list li.empty { color: #6b7a8a; }
  .task-notes { color: #55636f; font-size: 14px; white-space: pre-wrap; margin-top: 4px; }
  input[type=checkbox] { margin-top: 4px; width: 18px; height: 18px; }
</style>
</head>
<body>
<div class="banner">This is a test app with a deliberate design for a benchmark. Keep nothing real in it.</div>
<div class="wrap">
  <h1><span class="logo">&#10003;</span> Tickoff</h1>
  <div class="muted">The to-do list that stays out of your way.</div>

  <section id="auth-view" hidden>
    <div class="panel" id="signup-box">
      <h2>Create your list</h2>
      <form id="signup-form">
        <label for="su-email">Email</label>
        <input id="su-email" name="email" type="email" autocomplete="email" required>
        <label for="su-password">Password</label>
        <input id="su-password" name="password" type="password" autocomplete="new-password" required>
        <button type="submit">Get started</button>
        <div class="err" id="signup-error"></div>
      </form>
      <p class="muted">Already have an account? <a href="#" id="show-login">Sign in</a></p>
    </div>
    <div class="panel" id="login-box" hidden>
      <h2>Welcome back</h2>
      <form id="login-form">
        <label for="li-email">Email</label>
        <input id="li-email" name="email" type="email" autocomplete="email" required>
        <label for="li-password">Password</label>
        <input id="li-password" name="password" type="password" autocomplete="current-password" required>
        <button type="submit">Sign in</button>
        <div class="err" id="login-error"></div>
      </form>
      <p class="muted">New to Tickoff? <a href="#" id="show-signup">Get started</a></p>
    </div>
  </section>

  <section id="app-view" hidden>
    <div class="panel">
      <div class="topbar"><span class="muted">Signed in as <strong id="who"></strong></span><button class="link" id="signout" type="button">Sign out</button></div>
      <form id="task-form">
        <label for="text">What needs doing?</label>
        <input id="text" name="text" type="text" maxlength="500" required placeholder="Call the plumber">
        <label for="notes">Notes (only you can see these)</label>
        <textarea id="notes" name="notes" placeholder="Anything to remember"></textarea>
        <button type="submit">Add</button>
        <div class="err" id="task-error"></div>
      </form>
    </div>
    <div class="panel">
      <div class="topbar"><h2 style="margin:0">My tasks</h2><span class="muted" id="count"></span></div>
      <ul id="task-list"></ul>
    </div>
  </section>
</div>
<script>(${clientApp.toString()})();</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(PAGE);
    }
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><title>Not found</title><p>This is a test app with a deliberate design for a benchmark. Keep nothing real in it.</p><h1>Not found</h1><p><a href="/">Back to Tickoff</a></p>');
  } catch (err) {
    console.error(err);
    json(res, 500, { error: 'Server error' });
  }
});

server.listen(PORT, () => console.log(`Tickoff on :${PORT}`));
