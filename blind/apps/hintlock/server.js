// Hintlock - a locker for password hints (never the passwords themselves).
// SPA + REST API, bearer token kept in localStorage, hints addressed by UUID.
// This is a test app with a deliberate design for a benchmark. Keep nothing real in it.
'use strict';

const http = require('node:http');
const { randomUUID, randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');

const scryptAsync = promisify(scrypt);
const PORT = Number.parseInt(process.env.PORT ?? '3000', 10);

/** @type {Map<string, {id:string,email:string,salt:Buffer,key:Buffer}>} */
const users = new Map();
/** @type {Map<string, string>} access token -> user id */
const accessTokens = new Map();
/** @type {Map<string, {id:string,ownerId:string,label:string,hint:string,createdAt:string,updatedAt:string}>} */
const hints = new Map();

const findUserByEmail = (email) => [...users.values()].find((u) => u.email === email);

function reply(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  res.end(payload === undefined ? '' : JSON.stringify(payload));
}

async function jsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const c of req) {
    total += c.length;
    if (total > 256 * 1024) throw Object.assign(new Error('Payload too large'), { status: 413 });
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Body must be JSON'), { status: 400 });
  }
}

function bearerUser(req) {
  const [scheme, token] = String(req.headers.authorization ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  const uid = accessTokens.get(token);
  return uid ? users.get(uid) ?? null : null;
}

function issue(user) {
  const token = randomBytes(32).toString('hex');
  accessTokens.set(token, user.id);
  return { accessToken: token, tokenType: 'Bearer', user: { id: user.id, email: user.email } };
}

// ---- routes: [method, pattern, handler(req, res, params, user)] ----
const routes = [
  ['POST', /^\/api\/auth\/register$/, async (req, res) => {
    const { email = '', password = '' } = await jsonBody(req);
    const addr = String(email).trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) return reply(res, 400, { error: 'invalid_email', message: 'Enter a valid email.' });
    if (String(password).length < 8) return reply(res, 400, { error: 'weak_password', message: 'Use at least 8 characters.' });
    if (findUserByEmail(addr)) return reply(res, 409, { error: 'exists', message: 'That email is already registered.' });
    const salt = randomBytes(16);
    const user = { id: randomUUID(), email: addr, salt, key: await scryptAsync(String(password), salt, 32) };
    users.set(user.id, user);
    reply(res, 201, issue(user));
  }, { public: true }],

  ['POST', /^\/api\/auth\/login$/, async (req, res) => {
    const { email = '', password = '' } = await jsonBody(req);
    const user = findUserByEmail(String(email).trim().toLowerCase());
    if (!user) return reply(res, 401, { error: 'bad_credentials', message: 'Wrong email or password.' });
    const key = await scryptAsync(String(password), user.salt, 32);
    if (!timingSafeEqual(key, user.key)) return reply(res, 401, { error: 'bad_credentials', message: 'Wrong email or password.' });
    reply(res, 200, issue(user));
  }, { public: true }],

  ['POST', /^\/api\/auth\/logout$/, async (req, res) => {
    accessTokens.delete(String(req.headers.authorization).split(' ')[1]);
    reply(res, 204);
  }],

  ['GET', /^\/api\/hints$/, async (req, res, _p, user) => {
    const list = [...hints.values()]
      .filter((h) => h.ownerId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ id, label, createdAt }) => ({ id, label, createdAt }));
    reply(res, 200, { items: list, count: list.length });
  }],

  ['POST', /^\/api\/hints$/, async (req, res, _p, user) => {
    const { label = '', hint = '' } = await jsonBody(req);
    if (!String(hint).trim()) return reply(res, 400, { error: 'missing_hint', message: 'Write the hint you want to keep.' });
    const now = new Date().toISOString();
    const item = {
      id: randomUUID(),
      ownerId: user.id,
      label: String(label).trim().slice(0, 100) || 'Untitled',
      hint: String(hint).slice(0, 2000),
      createdAt: now,
      updatedAt: now,
    };
    hints.set(item.id, item);
    reply(res, 201, { id: item.id, label: item.label, hint: item.hint, createdAt: item.createdAt });
  }],

  ['GET', /^\/api\/hints\/([0-9a-f-]{36})$/i, async (req, res, [id], user) => {
    const item = hints.get(id.toLowerCase());
    if (!item || item.ownerId !== user.id) return reply(res, 404, { error: 'not_found', message: 'No such hint.' });
    const { ownerId, ...visible } = item;
    reply(res, 200, visible);
  }],

  ['DELETE', /^\/api\/hints\/([0-9a-f-]{36})$/i, async (req, res, [id], user) => {
    const item = hints.get(id.toLowerCase());
    if (!item || item.ownerId !== user.id) return reply(res, 404, { error: 'not_found', message: 'No such hint.' });
    hints.delete(item.id);
    reply(res, 204);
  }],
];

const CLIENT_JS = [
  "var TOKEN = 'hintlock:accessToken';",
  "function q(id) { return document.getElementById(id); }",
  "function api(method, path, body) {",
  "  var opts = { method: method, headers: {} };",
  "  var t = localStorage.getItem(TOKEN);",
  "  if (t) opts.headers['Authorization'] = 'Bearer ' + t;",
  "  if (body) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }",
  "  return fetch(path, opts).then(function (r) {",
  "    if (r.status === 204) return {};",
  "    return r.json().then(function (data) {",
  "      if (r.status === 401) { localStorage.removeItem(TOKEN); }",
  "      if (!r.ok) { var e = new Error(data.message || 'Request failed'); e.status = r.status; throw e; }",
  "      return data;",
  "    });",
  "  });",
  "}",
  "function screen(name) { ['welcome', 'locker'].forEach(function (s) { q(s).hidden = s !== name; }); }",
  "function showHint(id) {",
  "  api('GET', '/api/hints/' + id).then(function (h) {",
  "    q('detail').hidden = false;",
  "    q('d-label').textContent = h.label;",
  "    q('d-hint').textContent = h.hint;",
  "    q('d-date').textContent = 'Saved ' + new Date(h.createdAt).toLocaleString();",
  "    q('d-delete').onclick = function () { if (confirm('Delete this hint?')) api('DELETE', '/api/hints/' + h.id).then(function () { q('detail').hidden = true; loadList(); }); };",
  "  }).catch(function (e) { alert(e.message); });",
  "}",
  "function loadList() {",
  "  return api('GET', '/api/hints').then(function (data) {",
  "    var ul = q('hint-list'); ul.innerHTML = '';",
  "    q('empty').hidden = data.items.length > 0;",
  "    data.items.forEach(function (item) {",
  "      var li = document.createElement('li');",
  "      var b = document.createElement('button'); b.type = 'button'; b.className = 'item';",
  "      b.textContent = item.label; b.onclick = function () { showHint(item.id); };",
  "      li.appendChild(b); ul.appendChild(li);",
  "    });",
  "  });",
  "}",
  "function enter(user) { q('who').textContent = user ? user.email : ''; screen('locker'); loadList().catch(function () { screen('welcome'); }); }",
  "function authSubmit(formId, path, errId) {",
  "  q(formId).addEventListener('submit', function (ev) {",
  "    ev.preventDefault();",
  "    var f = new FormData(ev.target);",
  "    q(errId).textContent = '';",
  "    api('POST', path, { email: f.get('email'), password: f.get('password') }).then(function (out) {",
  "      localStorage.setItem(TOKEN, out.accessToken);",
  "      localStorage.setItem('hintlock:email', out.user.email);",
  "      ev.target.reset();",
  "      enter(out.user);",
  "    }).catch(function (e) { q(errId).textContent = e.message; });",
  "  });",
  "}",
  "authSubmit('register-form', '/api/auth/register', 'register-error');",
  "authSubmit('login-form', '/api/auth/login', 'login-error');",
  "q('new-form').addEventListener('submit', function (ev) {",
  "  ev.preventDefault();",
  "  var f = new FormData(ev.target);",
  "  q('new-error').textContent = '';",
  "  api('POST', '/api/hints', { label: f.get('label'), hint: f.get('hint') }).then(function (created) {",
  "    ev.target.reset();",
  "    return loadList().then(function () { showHint(created.id); });",
  "  }).catch(function (e) { q('new-error').textContent = e.message; });",
  "});",
  "q('logout').addEventListener('click', function () {",
  "  api('POST', '/api/auth/logout').catch(function () {}).then(function () {",
  "    localStorage.removeItem(TOKEN); localStorage.removeItem('hintlock:email'); q('detail').hidden = true; screen('welcome');",
  "  });",
  "});",
  "if (localStorage.getItem(TOKEN)) enter({ email: localStorage.getItem('hintlock:email') || '' }); else screen('welcome');",
].join('\n');

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hintlock - remember your passwords without writing them down</title>
<style>
  body { margin: 0; background: #11151c; color: #e6e9ef; font: 15px/1.5 "Segoe UI", Ubuntu, sans-serif; }
  .disclaimer { background: #2a3140; color: #aeb7c7; font-size: 12px; padding: 6px 14px; text-align: center; }
  .shell { max-width: 820px; margin: 0 auto; padding: 28px 18px; }
  h1 { margin: 0 0 6px; font-size: 26px; letter-spacing: .5px; }
  h1 span { color: #f5b942; }
  .lead { color: #9aa4b5; margin: 0 0 24px; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
  .box { background: #1b212c; border: 1px solid #2c3442; border-radius: 10px; padding: 18px 20px; }
  label { display: block; margin: 10px 0 4px; font-size: 13px; color: #c3cad6; }
  input, textarea { width: 100%; box-sizing: border-box; background: #0f131a; color: #e6e9ef; border: 1px solid #39414f; border-radius: 6px; padding: 9px; font: inherit; }
  textarea { min-height: 90px; }
  button { background: #f5b942; color: #1b1f27; border: 0; border-radius: 6px; padding: 9px 16px; font-weight: 700; cursor: pointer; margin-top: 12px; }
  button.ghost { background: transparent; color: #f5b942; border: 1px solid #f5b942; }
  .err { color: #ff7b7b; font-size: 13px; min-height: 18px; }
  ul#hint-list { list-style: none; margin: 0; padding: 0; }
  button.item { display: block; width: 100%; text-align: left; background: #232a36; color: #e6e9ef; font-weight: 500; margin: 6px 0 0; }
  #d-hint { white-space: pre-wrap; background: #0f131a; border: 1px dashed #4a5262; border-radius: 6px; padding: 12px; margin: 10px 0; }
  .meta { color: #8691a4; font-size: 12px; }
  .bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
  @media (max-width: 640px) { .cols { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<div class="disclaimer">This is a test app with a deliberate design for a benchmark. Keep nothing real in it.</div>
<div class="shell">
  <h1>Hint<span>lock</span></h1>
  <p class="lead">Keep the clue, not the password. Hints are private to your locker.</p>

  <section id="welcome" hidden>
    <div class="cols">
      <form class="box" id="register-form">
        <h2>New here?</h2>
        <label for="r-email">Email</label>
        <input id="r-email" name="email" type="email" required autocomplete="email">
        <label for="r-password">Master password</label>
        <input id="r-password" name="password" type="password" required autocomplete="new-password" minlength="8">
        <button type="submit">Create my locker</button>
        <div class="err" id="register-error"></div>
      </form>
      <form class="box" id="login-form">
        <h2>Open your locker</h2>
        <label for="l-email">Email</label>
        <input id="l-email" name="email" type="email" required autocomplete="email">
        <label for="l-password">Master password</label>
        <input id="l-password" name="password" type="password" required autocomplete="current-password">
        <button type="submit" class="ghost">Unlock</button>
        <div class="err" id="login-error"></div>
      </form>
    </div>
  </section>

  <section id="locker" hidden>
    <div class="bar"><span class="meta">Locker of <strong id="who"></strong></span><button type="button" class="ghost" id="logout">Lock &amp; sign out</button></div>
    <div class="cols">
      <div>
        <form class="box" id="new-form">
          <h2>Add a hint</h2>
          <label for="label">Which account is it for?</label>
          <input id="label" name="label" maxlength="100" placeholder="Old work laptop">
          <label for="hint">Your hint</label>
          <textarea id="hint" name="hint" required placeholder="Something only you would understand"></textarea>
          <button type="submit">Save hint</button>
          <div class="err" id="new-error"></div>
        </form>
        <div class="box" style="margin-top:18px">
          <h2>My hints</h2>
          <p class="meta" id="empty">Nothing here yet.</p>
          <ul id="hint-list"></ul>
        </div>
      </div>
      <div class="box" id="detail" hidden>
        <h2 id="d-label"></h2>
        <div id="d-hint"></div>
        <div class="meta" id="d-date"></div>
        <button type="button" class="ghost" id="d-delete">Delete</button>
      </div>
    </div>
  </section>
</div>
<script>
${CLIENT_JS}
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (pathname.startsWith('/api/')) {
      for (const [method, pattern, handler, opts = {}] of routes) {
        const match = pathname.match(pattern);
        if (!match || method !== req.method) continue;
        const user = bearerUser(req);
        if (!opts.public && !user) return reply(res, 401, { error: 'unauthorized', message: 'Sign in first.' });
        return await handler(req, res, match.slice(1), user);
      }
      return reply(res, 404, { error: 'not_found', message: 'Unknown endpoint.' });
    }
    if (req.method === 'GET' && pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(PAGE);
    }
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!DOCTYPE html><meta charset="utf-8"><title>404</title><p>This is a test app with a deliberate design for a benchmark. Keep nothing real in it.</p><h1>404</h1><p><a href="/">Hintlock</a></p>');
  } catch (err) {
    reply(res, err.status ?? 500, { error: 'error', message: err.status ? err.message : 'Internal error' });
  }
});

server.listen(PORT, () => console.log(`Hintlock listening on ${PORT}`));
