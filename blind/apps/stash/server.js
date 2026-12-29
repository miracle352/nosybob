/*
 * Stash - save links for later, with a private note on each.
 * Sign-up is a plain form post; the app itself is a page that calls a JSON API.
 * Cookie session.
 * This is a test app with a deliberate design for a benchmark. Keep nothing real in it.
 */
var http = require('node:http');
var crypto = require('node:crypto');
var querystring = require('node:querystring');

var PORT = parseInt(process.env.PORT || '3000', 10);
var NOTICE = 'This is a test app with a deliberate design for a benchmark. Keep nothing real in it.';

var users = [];        // { id, email, pass }
var bookmarks = [];    // { id, userId, url, title, note, savedAt }
var sessions = {};     // sid -> userId
var lastUserId = 0;
var lastBookmarkId = 0;

function hashPass(pw, salt) {
  salt = salt || crypto.randomBytes(12).toString('hex');
  return salt + ':' + crypto.createHash('sha256').update(salt + pw).digest('hex');
}
function passOk(stored, pw) {
  var salt = stored.split(':')[0];
  return hashPass(pw, salt) === stored;
}

function getCookie(req, name) {
  var parts = (req.headers.cookie || '').split(/;\s*/);
  for (var i = 0; i < parts.length; i++) {
    var kv = parts[i].split('=');
    if (kv[0] === name) return kv.slice(1).join('=');
  }
  return null;
}

function whoami(req) {
  var sid = getCookie(req, 'stash_sid');
  if (!sid || !(sid in sessions)) return null;
  var uid = sessions[sid];
  for (var i = 0; i < users.length; i++) if (users[i].id === uid) return users[i];
  return null;
}

function startSession(user) {
  var sid = crypto.randomUUID();
  sessions[sid] = user.id;
  return 'stash_sid=' + sid + '; Path=/; HttpOnly; SameSite=Lax';
}

function collect(req, cb) {
  var data = '';
  req.on('data', function (c) { data += c; if (data.length > 1e6) req.destroy(); });
  req.on('end', function () { cb(data); });
}

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function sendJSON(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}
function sendHTML(res, code, body, headers) {
  var h = { 'Content-Type': 'text/html; charset=utf-8' };
  for (var k in headers || {}) h[k] = headers[k];
  res.writeHead(code, h);
  res.end(body);
}
function redirect(res, to, headers) {
  var h = { Location: to };
  for (var k in headers || {}) h[k] = headers[k];
  res.writeHead(302, h);
  res.end();
}

var CSS = [
  'body{margin:0;font-family:Verdana,Geneva,sans-serif;background:#f4f1fb;color:#2a2440}',
  '.note{font-size:11px;color:#5b4f86;background:#e7e1f7;padding:5px 12px}',
  '.bar{background:#5b3fd1;color:#fff;padding:12px 22px;display:flex;align-items:center}',
  '.bar b{font-size:19px;flex:1}',
  '.bar a,.bar button{color:#fff;margin-left:14px;background:none;border:0;font:inherit;cursor:pointer;text-decoration:underline}',
  '.c{max-width:640px;margin:30px auto;padding:0 16px}',
  '.card{background:#fff;border-radius:10px;padding:18px 20px;margin-bottom:14px;box-shadow:0 1px 2px rgba(40,20,90,.12)}',
  'label{display:block;font-size:13px;font-weight:bold;margin:10px 0 4px}',
  'input,textarea{width:100%;box-sizing:border-box;padding:9px;border:1px solid #cbc2e6;border-radius:6px;font:14px Verdana,sans-serif}',
  'textarea{min-height:80px}',
  '.go{background:#5b3fd1;color:#fff;border:0;border-radius:6px;padding:9px 16px;font-weight:bold;cursor:pointer;margin-top:12px}',
  '.err{color:#b00020;font-size:13px}',
  '.bm{border-bottom:1px solid #eee9f8;padding:10px 0}',
  '.bm a{color:#5b3fd1;font-weight:bold;word-break:break-all}',
  '.bm .n{white-space:pre-wrap;font-size:13px;color:#4a4362;margin-top:4px}',
  '.muted{color:#837a9e;font-size:12px}'
].join('\n');

function shell(title, inner, loggedIn) {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + esc(title) + ' - Stash</title><style>' + CSS + '</style></head><body>' +
    '<div class="note">' + NOTICE + '</div>' +
    '<div class="bar"><b>Stash</b>' +
    (loggedIn
      ? '<a href="/app">My stash</a><form method="post" action="/logout" style="display:inline"><button type="submit">Log out</button></form>'
      : '<a href="/login">Log in</a><a href="/">Join</a>') +
    '</div><div class="c">' + inner + '</div></body></html>';
}

function joinPage(err, email) {
  return shell('Join', '<div class="card"><h2>Save links. Add a note. Find them later.</h2>' +
    '<p class="muted">Your stash is private to you.</p>' +
    (err ? '<p class="err">' + esc(err) + '</p>' : '') +
    '<form method="post" action="/join">' +
    '<label for="email">Email</label><input id="email" name="email" type="email" required value="' + esc(email) + '">' +
    '<label for="password">Choose a password</label><input id="password" name="password" type="password" required>' +
    '<button class="go" type="submit">Join Stash</button></form>' +
    '<p class="muted">Already stashing? <a href="/login">Log in</a></p></div>', false);
}

function loginPage(err, email) {
  return shell('Log in', '<div class="card"><h2>Log in</h2>' +
    (err ? '<p class="err">' + esc(err) + '</p>' : '') +
    '<form method="post" action="/login">' +
    '<label for="email">Email</label><input id="email" name="email" type="email" required value="' + esc(email) + '">' +
    '<label for="password">Password</label><input id="password" name="password" type="password" required>' +
    '<button class="go" type="submit">Log in</button></form>' +
    '<p class="muted">No account? <a href="/">Join Stash</a></p></div>', false);
}

// The app page. All data comes from the JSON API below.
var APP_SCRIPT = [
  'var ME = null;',
  'function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }',
  'function render(list) {',
  '  var box = document.getElementById("list"); box.innerHTML = "";',
  '  if (!list.length) { box.appendChild(el("p", "muted", "Nothing stashed yet.")); return; }',
  '  list.slice().reverse().forEach(function (b) {',
  '    var row = el("div", "bm");',
  '    var a = el("a", null, b.title || b.url); a.href = /^https?:\\/\\//.test(b.url) ? b.url : "#"; a.target = "_blank"; a.rel = "noopener";',
  '    row.appendChild(a);',
  '    if (b.title && b.url) row.appendChild(el("div", "muted", b.url));',
  '    if (b.note) row.appendChild(el("div", "n", b.note));',
  '    row.appendChild(el("div", "muted", "Saved " + new Date(b.savedAt).toLocaleString()));',
  '    box.appendChild(row);',
  '  });',
  '}',
  'function load() {',
  '  fetch("/api/users/" + ME.id + "/bookmarks").then(function (r) { return r.json(); }).then(function (d) { render(d.bookmarks); });',
  '}',
  'fetch("/api/me").then(function (r) { if (!r.ok) throw new Error("auth"); return r.json(); }).then(function (me) {',
  '  ME = me; document.getElementById("who").textContent = me.email; load();',
  '}).catch(function () { location.href = "/login"; });',
  'document.getElementById("add").addEventListener("submit", function (ev) {',
  '  ev.preventDefault();',
  '  var f = ev.target;',
  '  var payload = { url: document.getElementById("url").value, title: document.getElementById("title").value, note: document.getElementById("note").value };',
  '  document.getElementById("err").textContent = "";',
  '  fetch("/api/bookmarks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })',
  '    .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || "Could not save"); return d; }); })',
  '    .then(function () { f.reset(); load(); })',
  '    .catch(function (e) { document.getElementById("err").textContent = e.message; });',
  '});'
].join('\n');

function appPage() {
  return shell('My stash',
    '<div class="card"><p class="muted">Signed in as <span id="who"></span></p>' +
    '<form id="add">' +
    '<label for="url">Link</label><input id="url" name="url" type="text" placeholder="https://example.com/article" required>' +
    '<label for="title">Title (optional)</label><input id="title" name="title" type="text">' +
    '<label for="note">Why are you saving this?</label><textarea id="note" name="note" placeholder="A note just for you"></textarea>' +
    '<button class="go" type="submit">Stash it</button> <span class="err" id="err"></span>' +
    '</form></div>' +
    '<div class="card"><h3 style="margin-top:0">Your stash</h3><div id="list"><p class="muted">Loading...</p></div></div>' +
    '<script>' + APP_SCRIPT + '</script>', true);
}

http.createServer(function (req, res) {
  var u = new URL(req.url, 'http://localhost');
  var path = u.pathname;
  var me = whoami(req);

  if (req.method === 'GET' && path === '/') {
    if (me) return redirect(res, '/app');
    return sendHTML(res, 200, joinPage('', ''));
  }

  if (req.method === 'POST' && path === '/join') {
    return collect(req, function (raw) {
      var f = querystring.parse(raw);
      var email = String(f.email || '').trim().toLowerCase();
      var pw = String(f.password || '');
      if (email.indexOf('@') < 1) return sendHTML(res, 400, joinPage('That email doesn\'t look right.', email));
      if (pw.length < 6) return sendHTML(res, 400, joinPage('Pick a password with 6 or more characters.', email));
      for (var i = 0; i < users.length; i++) if (users[i].email === email) return sendHTML(res, 409, joinPage('That email is already registered.', email));
      var user = { id: ++lastUserId, email: email, pass: hashPass(pw) };
      users.push(user);
      redirect(res, '/app', { 'Set-Cookie': startSession(user) });
    });
  }

  if (path === '/login') {
    if (req.method === 'GET') return sendHTML(res, 200, loginPage('', ''));
    if (req.method === 'POST') {
      return collect(req, function (raw) {
        var f = querystring.parse(raw);
        var email = String(f.email || '').trim().toLowerCase();
        var user = null;
        for (var i = 0; i < users.length; i++) if (users[i].email === email) user = users[i];
        if (!user || !passOk(user.pass, String(f.password || ''))) return sendHTML(res, 401, loginPage('Wrong email or password.', email));
        redirect(res, '/app', { 'Set-Cookie': startSession(user) });
      });
    }
  }

  if (req.method === 'POST' && path === '/logout') {
    var sid = getCookie(req, 'stash_sid');
    if (sid) delete sessions[sid];
    return redirect(res, '/', { 'Set-Cookie': 'stash_sid=; Path=/; Max-Age=0' });
  }

  if (req.method === 'GET' && path === '/app') {
    if (!me) return redirect(res, '/login');
    return sendHTML(res, 200, appPage());
  }

  // ---- JSON API ----
  if (req.method === 'GET' && path === '/api/me') {
    if (!me) return sendJSON(res, 401, { error: 'not logged in' });
    return sendJSON(res, 200, { id: me.id, email: me.email });
  }

  var m = path.match(/^\/api\/users\/(\d+)\/bookmarks$/);
  if (req.method === 'GET' && m) {
    var uid = parseInt(m[1], 10);
    var list = bookmarks.filter(function (b) { return b.userId === uid; });
    return sendJSON(res, 200, { userId: uid, bookmarks: list });
  }

  if (req.method === 'POST' && path === '/api/bookmarks') {
    if (!me) return sendJSON(res, 401, { error: 'not logged in' });
    return collect(req, function (raw) {
      var data;
      try { data = JSON.parse(raw || '{}'); } catch (e) { return sendJSON(res, 400, { error: 'bad json' }); }
      var link = String(data.url || '').trim();
      if (!link) return sendJSON(res, 400, { error: 'A link is required' });
      var bm = {
        id: ++lastBookmarkId,
        userId: me.id,
        url: link.slice(0, 2000),
        title: String(data.title || '').trim().slice(0, 200),
        note: String(data.note || '').slice(0, 5000),
        savedAt: new Date().toISOString()
      };
      bookmarks.push(bm);
      sendJSON(res, 201, bm);
    });
  }

  var d = path.match(/^\/api\/bookmarks\/(\d+)$/);
  if (req.method === 'DELETE' && d) {
    if (!me) return sendJSON(res, 401, { error: 'not logged in' });
    var idx = bookmarks.findIndex(function (b) { return b.id === parseInt(d[1], 10) && b.userId === me.id; });
    if (idx < 0) return sendJSON(res, 404, { error: 'not found' });
    bookmarks.splice(idx, 1);
    return sendJSON(res, 200, { ok: true });
  }

  if (path.indexOf('/api/') === 0) return sendJSON(res, 404, { error: 'not found' });
  sendHTML(res, 404, shell('Not found', '<div class="card"><h2>Not found</h2><p><a href="/">Home</a></p></div>', !!me));
}).listen(PORT, function () {
  console.log('Stash listening on ' + PORT);
});
