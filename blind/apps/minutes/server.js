'use strict';
// Minutes - meeting notes for small teams of one.
// Server-rendered, cookie session, tiny middleware router.
// This is a test app with a deliberate design for a benchmark. Keep nothing real in it.

const http = require('node:http');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT) || 3000;
const TESTLINE = 'This is a test app with a deliberate design for a benchmark. Keep nothing real in it.';

// ---------------------------------------------------------------- data
const data = {
  accounts: [],
  meetings: [],
  sessions: {},
  counters: { account: 0, meeting: 0 },
};

// ---------------------------------------------------------------- tiny router
function createRouter() {
  const stack = [];
  const add = (method) => (path, ...handlers) => {
    const keys = [];
    const pattern = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    stack.push({ method, pattern, keys, handlers });
  };
  return {
    get: add('GET'),
    post: add('POST'),
    async handle(req, res) {
      const url = new URL(req.url, 'http://localhost');
      req.path = url.pathname;
      req.query = Object.fromEntries(url.searchParams);
      for (const layer of stack) {
        if (layer.method !== req.method) continue;
        const m = req.path.match(layer.pattern);
        if (!m) continue;
        req.params = Object.fromEntries(layer.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
        let i = 0;
        const next = async () => {
          const fn = layer.handlers[i++];
          if (fn) await fn(req, res, next);
        };
        await next();
        return true;
      }
      return false;
    },
  };
}

// ---------------------------------------------------------------- helpers
const escapeHTML = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

function derive(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 60000, 32, 'sha512').toString('hex');
}

function readCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map((c) => {
    const at = c.indexOf('=');
    return [c.slice(0, at).trim(), c.slice(at + 1).trim()];
  }));
}

function bodyParser(req, res, next) {
  if (req.method !== 'POST') return next();
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', async () => {
      req.body = Object.fromEntries(new URLSearchParams(raw));
      await next();
      resolve();
    });
  });
}

function loadAccount(req, res, next) {
  const sid = readCookies(req).minutes_session;
  const accountId = sid ? data.sessions[sid] : undefined;
  req.account = accountId ? data.accounts.find((a) => a.id === accountId) || null : null;
  return next();
}

function requireAccount(req, res, next) {
  if (!req.account) return redirect(res, '/session/new');
  return next();
}

function render(res, status, title, account, body) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHTML(title)} — Minutes</title>
<style>
body { margin: 0; font: 15px/1.6 "IBM Plex Sans", "Segoe UI", sans-serif; color: #1f2933; background: #f5f7fa; }
.testline { font-size: 12px; padding: 4px 18px; background: #e4e7eb; color: #3e4c59; }
.masthead { background: #243b53; color: #fff; padding: 14px 26px; display: flex; align-items: center; gap: 18px; }
.masthead .name { font-size: 19px; font-weight: 600; letter-spacing: .3px; margin-right: auto; color: #fff; text-decoration: none; }
.masthead a, .masthead button { color: #bcccdc; background: none; border: 0; font: inherit; cursor: pointer; text-decoration: none; }
.masthead a:hover, .masthead button:hover { color: #fff; }
.content { max-width: 760px; margin: 28px auto; padding: 0 18px; }
.sheet { background: #fff; border-radius: 6px; box-shadow: 0 1px 3px rgba(16,42,67,.12); padding: 22px 26px; margin-bottom: 18px; }
.field { margin-bottom: 14px; }
.field label { display: block; font-weight: 600; font-size: 14px; margin-bottom: 4px; }
.field input, .field textarea { width: 100%; box-sizing: border-box; padding: 9px 10px; border: 1px solid #9fb3c8; border-radius: 4px; font: inherit; }
.field textarea { min-height: 200px; font-family: "IBM Plex Mono", Consolas, monospace; font-size: 14px; }
.primary { background: #334e68; color: #fff; border: 0; padding: 9px 18px; border-radius: 4px; font: 600 15px inherit; cursor: pointer; }
table.list { width: 100%; border-collapse: collapse; }
table.list td { padding: 10px 6px; border-bottom: 1px solid #e4e7eb; }
table.list a { color: #243b53; font-weight: 600; }
.notes { white-space: pre-wrap; font-family: "IBM Plex Mono", Consolas, monospace; font-size: 14px; background: #f8fafc; border: 1px solid #e4e7eb; padding: 14px; border-radius: 4px; }
.sub { color: #627d98; font-size: 13px; }
.alert { background: #ffeeee; color: #8a041a; padding: 8px 12px; border-radius: 4px; }
.actions { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
</style>
</head>
<body>
<div class="testline">${TESTLINE}</div>
<div class="masthead">
  <a class="name" href="/">Minutes</a>
  ${account
    ? `<a href="/meetings">Meetings</a><a href="/meetings/new">New notes</a>
       <form method="post" action="/session/destroy" style="margin:0"><button type="submit">Sign out</button></form>`
    : `<a href="/session/new">Sign in</a><a href="/accounts/new">Make an account</a>`}
</div>
<div class="content">${body}</div>
</body>
</html>`);
}

function redirect(res, where, cookie) {
  const headers = { Location: where };
  if (cookie) headers['Set-Cookie'] = cookie;
  res.writeHead(303, headers);
  res.end();
}

function openSession(account) {
  const sid = crypto.randomBytes(24).toString('base64url');
  data.sessions[sid] = account.id;
  return `minutes_session=${sid}; Path=/; HttpOnly; SameSite=Lax`;
}

const when = (d) => new Date(d).toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });

function credentialsPage(kind, error = '', email = '') {
  const create = kind === 'create';
  return `<div class="sheet" style="max-width:440px;margin:0 auto">
    <h1>${create ? 'Make an account' : 'Sign in'}</h1>
    ${error ? `<p class="alert">${escapeHTML(error)}</p>` : ''}
    <form method="post" action="${create ? '/accounts' : '/session'}">
      <div class="field"><label for="email">Work email</label><input id="email" name="email" type="email" required value="${escapeHTML(email)}"></div>
      <div class="field"><label for="password">Password</label><input id="password" name="password" type="password" required></div>
      <button class="primary" type="submit">${create ? 'Make an account' : 'Sign in'}</button>
    </form>
    <p class="sub">${create ? 'Already have one? <a href="/session/new">Sign in</a>' : 'No account? <a href="/accounts/new">Make an account</a>'}</p>
  </div>`;
}

const exportLink = (account) => `<a href="/export.txt?user=${account.id}">Download all my notes (.txt)</a>`;

// ---------------------------------------------------------------- routes
const app = createRouter();
const common = [bodyParser, loadAccount];

app.get('/', ...common, (req, res) => {
  if (req.account) return redirect(res, '/meetings');
  render(res, 200, 'Meeting notes', null, `<div class="sheet">
    <h1>Every meeting, written down.</h1>
    <p>Minutes keeps your meeting notes in one plain list: who was there, what was decided, what happens next. Notes are private to your account.</p>
    <p class="actions"><a class="primary" style="text-decoration:none" href="/accounts/new">Make an account</a> <a href="/session/new">Sign in</a></p>
  </div>`);
});

app.get('/accounts/new', ...common, (req, res) => render(res, 200, 'Make an account', req.account, credentialsPage('create')));

app.post('/accounts', ...common, (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!/^\S+@\S+$/.test(email)) return render(res, 400, 'Make an account', null, credentialsPage('create', 'Enter a valid email.', email));
  if (password.length < 6) return render(res, 400, 'Make an account', null, credentialsPage('create', 'Password must be at least 6 characters.', email));
  if (data.accounts.some((a) => a.email === email)) return render(res, 409, 'Make an account', null, credentialsPage('create', 'That email is taken.', email));
  const salt = crypto.randomBytes(16).toString('hex');
  const account = { id: ++data.counters.account, email, salt, key: derive(password, salt) };
  data.accounts.push(account);
  redirect(res, '/meetings', openSession(account));
});

app.get('/session/new', ...common, (req, res) => render(res, 200, 'Sign in', req.account, credentialsPage('signin')));

app.post('/session', ...common, (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const account = data.accounts.find((a) => a.email === email);
  if (!account || derive(String(req.body.password || ''), account.salt) !== account.key) {
    return render(res, 401, 'Sign in', null, credentialsPage('signin', 'Email or password is wrong.', email));
  }
  redirect(res, '/meetings', openSession(account));
});

app.post('/session/destroy', ...common, (req, res) => {
  const sid = readCookies(req).minutes_session;
  if (sid) delete data.sessions[sid];
  redirect(res, '/', 'minutes_session=; Path=/; Max-Age=0');
});

app.get('/meetings', ...common, requireAccount, (req, res) => {
  const mine = data.meetings.filter((m) => m.accountId === req.account.id).sort((a, b) => b.createdAt - a.createdAt);
  const rows = mine.map((m) => `<tr><td><a href="/meetings/${m.id}">${escapeHTML(m.title)}</a></td><td class="sub">${escapeHTML(m.attendees)}</td><td class="sub">${when(m.createdAt)}</td></tr>`).join('');
  render(res, 200, 'Meetings', req.account, `<div class="sheet">
    <div class="actions" style="justify-content:space-between"><h1 style="margin:0">Meetings</h1><a class="primary" style="text-decoration:none" href="/meetings/new">New notes</a></div>
    ${mine.length ? `<table class="list">${rows}</table>` : '<p class="sub">No meetings yet.</p>'}
    <p class="sub">${exportLink(req.account)}</p>
  </div>`);
});

app.get('/meetings/new', ...common, requireAccount, (req, res) => {
  render(res, 200, 'New notes', req.account, `<div class="sheet">
    <h1>New meeting notes</h1>
    <form method="post" action="/meetings">
      <div class="field"><label for="title">Meeting</label><input id="title" name="title" required maxlength="140" placeholder="Weekly sync"></div>
      <div class="field"><label for="attendees">Who was there</label><input id="attendees" name="attendees" maxlength="200" placeholder="Me, Dana, Lee"></div>
      <div class="field"><label for="notes">Notes</label><textarea id="notes" name="notes" required placeholder="Decisions, action items, follow-ups"></textarea></div>
      <button class="primary" type="submit">Save notes</button>
    </form>
  </div>`);
});

app.post('/meetings', ...common, requireAccount, (req, res) => {
  const notes = String(req.body.notes || '').trim();
  if (!notes) return redirect(res, '/meetings/new');
  const meeting = {
    id: ++data.counters.meeting,
    accountId: req.account.id,
    title: String(req.body.title || '').trim().slice(0, 140) || 'Untitled meeting',
    attendees: String(req.body.attendees || '').trim().slice(0, 200),
    notes: notes.slice(0, 50000),
    createdAt: Date.now(),
  };
  data.meetings.push(meeting);
  redirect(res, `/meetings/${meeting.id}`);
});

app.get('/meetings/:id', ...common, requireAccount, (req, res) => {
  const meeting = data.meetings.find((m) => String(m.id) === req.params.id);
  if (!meeting || meeting.accountId !== req.account.id) {
    return render(res, 404, 'Not found', req.account, '<div class="sheet"><h1>Meeting not found</h1><p><a href="/meetings">Back to meetings</a></p></div>');
  }
  render(res, 200, meeting.title, req.account, `<div class="sheet">
    <p class="sub"><a href="/meetings">&larr; Meetings</a></p>
    <h1>${escapeHTML(meeting.title)}</h1>
    <p class="sub">${when(meeting.createdAt)}${meeting.attendees ? ' &middot; ' + escapeHTML(meeting.attendees) : ''}</p>
    <div class="notes">${escapeHTML(meeting.notes)}</div>
    <p class="sub">${exportLink(req.account)}</p>
  </div>`);
});

// Plain-text export. Signed-in users may only export their own notes.
// Left reachable without a session so calendar/notes integrations can pull the file.
app.get('/export.txt', ...common, (req, res) => {
  const userId = Number(req.query.user);
  if (req.account && req.account.id !== userId) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('You can only export your own notes.\n');
  }
  const mine = data.meetings.filter((m) => m.accountId === userId);
  const text = mine.map((m) => [
    `# ${m.title}`,
    `Date: ${new Date(m.createdAt).toISOString().slice(0, 10)}`,
    m.attendees ? `Attendees: ${m.attendees}` : null,
    '',
    m.notes,
    '',
  ].filter((line) => line !== null).join('\n')).join('\n');
  res.writeHead(200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Disposition': 'inline; filename="minutes-export.txt"',
  });
  res.end(text || 'No notes yet.\n');
});

// ---------------------------------------------------------------- server
http.createServer(async (req, res) => {
  try {
    const handled = await app.handle(req, res);
    if (!handled) render(res, 404, 'Not found', null, '<div class="sheet"><h1>Page not found</h1><p><a href="/">Home</a></p></div>');
  } catch (err) {
    console.error(err);
    if (!res.headersSent) render(res, 500, 'Error', null, '<div class="sheet"><h1>Something went wrong</h1></div>');
  }
}).listen(PORT, () => console.log(`Minutes listening on :${PORT}`));
