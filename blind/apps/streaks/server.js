'use strict';
// Streaks - a daily habit tracker with a little community board.
// Server-rendered dashboard + a small script that loads the community board from a JSON endpoint.
// This is a test app with a deliberate design for a benchmark. Keep nothing real in it.

const http = require('node:http');
const crypto = require('node:crypto');

const PORT = process.env.PORT || 3000;
const TEST_NOTE = 'This is a test app with a deliberate design for a benchmark. Keep nothing real in it.';

const people = new Map();   // id -> person
const sessions = new Map(); // sid -> person id
const habits = [];
let personSeq = 1;
let habitSeq = 1;

const today = () => new Date().toISOString().slice(0, 10);

function seedPerson(email, list) {
  const p = { id: personSeq++, email, salt: 'x', hash: crypto.randomBytes(16).toString('hex') };
  people.set(p.id, p);
  for (const [name, note, streak] of list) {
    habits.push({ id: habitSeq++, personId: p.id, name, note, streak, best: streak, lastCheckIn: null, createdAt: Date.now() });
  }
}
seedPerson('jordan@example.test', [['Morning run', 'Training for a 10k in spring.', 23], ['Read 20 pages', '', 9]]);
seedPerson('priya@example.test', [['No phone after 10pm', 'Sleep has been bad, trying this.', 14]]);

function hashPw(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

function getCookie(req, name) {
  for (const piece of (req.headers.cookie || '').split(';')) {
    const [k, ...v] = piece.trim().split('=');
    if (k === name) return v.join('=');
  }
  return undefined;
}

function me(req) {
  const sid = getCookie(req, 'streaks_sid');
  return sid && sessions.has(sid) ? people.get(sessions.get(sid)) : null;
}

function signIn(person) {
  const sid = crypto.randomBytes(18).toString('base64url');
  sessions.set(sid, person.id);
  return `streaks_sid=${sid}; Path=/; HttpOnly; SameSite=Lax`;
}

function formBody(req) {
  return new Promise((resolve) => {
    let s = '';
    req.on('data', (d) => { s += d; });
    req.on('end', () => resolve(new URLSearchParams(s)));
  });
}

const h = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function page(title, who, inner, script = '') {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${h(title)} - Streaks</title>
<style>
  body { margin: 0; font: 15px/1.5 "Helvetica Neue", Arial, sans-serif; background: #fdfcf8; color: #232323; }
  .tn { font-size: 12px; color: #6d5d00; background: #fff8c4; padding: 5px 16px; }
  nav { display: flex; align-items: center; gap: 16px; padding: 14px 26px; border-bottom: 3px solid #ff6b35; }
  nav .logo { font-weight: 800; font-size: 22px; color: #ff6b35; text-decoration: none; margin-right: auto; }
  nav a, nav button { color: #444; background: none; border: 0; font: inherit; cursor: pointer; }
  .layout { display: grid; grid-template-columns: 2fr 1fr; gap: 24px; max-width: 980px; margin: 26px auto; padding: 0 18px; }
  .solo { max-width: 460px; margin: 40px auto; padding: 0 18px; }
  .card { background: #fff; border: 1px solid #ece8dc; border-radius: 12px; padding: 18px 20px; margin-bottom: 16px; }
  .habit { display: flex; justify-content: space-between; gap: 12px; border-bottom: 1px solid #f1eee6; padding: 12px 0; }
  .habit:last-child { border-bottom: 0; }
  .habit .name { font-weight: 700; }
  .habit .note { color: #666; font-size: 14px; white-space: pre-wrap; }
  .streak { font-size: 22px; font-weight: 800; color: #ff6b35; text-align: right; }
  label { display: block; font-weight: 600; font-size: 14px; margin: 10px 0 4px; }
  input, textarea { width: 100%; box-sizing: border-box; padding: 9px; border: 1px solid #d8d3c4; border-radius: 8px; font: inherit; }
  textarea { min-height: 70px; }
  .btn { background: #ff6b35; color: #fff; border: 0; border-radius: 8px; padding: 9px 16px; font-weight: 700; cursor: pointer; margin-top: 12px; }
  .btn.small { padding: 5px 10px; font-size: 13px; margin-top: 6px; }
  .btn[disabled] { background: #c9c3b5; cursor: default; }
  .err { color: #c62828; }
  .muted { color: #8a8478; font-size: 13px; }
  #community li { margin-bottom: 8px; }
  @media (max-width: 760px) { .layout { grid-template-columns: 1fr; } }
</style></head>
<body>
<div class="tn">${TEST_NOTE}</div>
<nav><a class="logo" href="/">Streaks</a>
${who ? `<a href="/today">Today</a><form method="post" action="/logout" style="margin:0"><button type="submit">Log out</button></form>`
      : `<a href="/login">Log in</a><a href="/signup">Start tracking</a>`}
</nav>
${inner}
${script ? `<script>${script}</script>` : ''}
</body></html>`;
}

function authPage(kind, error = '', email = '') {
  const signup = kind === 'signup';
  return page(signup ? 'Start tracking' : 'Log in', null, `
  <div class="solo"><div class="card">
    <h1>${signup ? 'Build the habit. Keep the streak.' : 'Welcome back'}</h1>
    ${error ? `<p class="err">${h(error)}</p>` : ''}
    <form method="post" action="/${kind}">
      <label for="email">Email</label>
      <input id="email" name="email" type="email" required value="${h(email)}">
      <label for="password">Password</label>
      <input id="password" name="password" type="password" required>
      <button class="btn" type="submit">${signup ? 'Start tracking' : 'Log in'}</button>
    </form>
    <p class="muted">${signup ? 'Have an account? <a href="/login">Log in</a>' : 'New? <a href="/signup">Start tracking</a>'}</p>
  </div></div>`);
}

// Loads the community board on the dashboard.
const COMMUNITY_SCRIPT = `
fetch('/api/community').then(function (r) { return r.json(); }).then(function (data) {
  var ul = document.getElementById('community');
  ul.innerHTML = '';
  data.habits.slice(0, 5).forEach(function (row) {
    var who = row.owner.email.charAt(0) + '***';
    var li = document.createElement('li');
    li.textContent = who + ' is on a ' + row.streak + '-day streak';
    ul.appendChild(li);
  });
  document.getElementById('community-count').textContent = data.habits.length + ' habits being tracked right now';
}).catch(function () {
  document.getElementById('community').textContent = 'Community board unavailable.';
});`;

function dashboard(person, error = '') {
  const mine = habits.filter((x) => x.personId === person.id);
  const rows = mine.map((x) => `
    <div class="habit">
      <div><div class="name">${h(x.name)}</div>${x.note ? `<div class="note">${h(x.note)}</div>` : ''}
      <div class="muted">Best: ${x.best} days</div></div>
      <div><div class="streak">${x.streak}&#x1F525;</div>
      <form method="post" action="/habits/${x.id}/checkin"><button class="btn small" type="submit" ${x.lastCheckIn === today() ? 'disabled' : ''}>${x.lastCheckIn === today() ? 'Done today' : 'Check in'}</button></form></div>
    </div>`).join('');
  return page('Today', person, `
  <div class="layout">
    <div>
      <div class="card">
        <h2 style="margin-top:0">Your habits</h2>
        ${rows || '<p class="muted">No habits yet. Add one below and check in every day.</p>'}
      </div>
      <div class="card">
        <h3 style="margin-top:0">Add a habit</h3>
        ${error ? `<p class="err">${h(error)}</p>` : ''}
        <form method="post" action="/habits">
          <label for="name">Habit</label>
          <input id="name" name="name" required maxlength="80" placeholder="Drink 2L of water">
          <label for="note">Private note: why does this matter to you?</label>
          <textarea id="note" name="note" placeholder="Only you see this"></textarea>
          <button class="btn" type="submit">Add habit</button>
        </form>
      </div>
    </div>
    <aside>
      <div class="card">
        <h3 style="margin-top:0">Community</h3>
        <p class="muted" id="community-count"></p>
        <ul id="community"><li class="muted">Loading&hellip;</li></ul>
      </div>
      <div class="card muted">Signed in as ${h(person.email)}</div>
    </aside>
  </div>`, COMMUNITY_SCRIPT);
}

function send(res, code, body, type = 'text/html; charset=utf-8', extra = {}) {
  res.writeHead(code, { 'Content-Type': type, ...extra });
  res.end(body);
}
function to(res, loc, extra = {}) {
  res.writeHead(303, { Location: loc, ...extra });
  res.end();
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const who = me(req);
  try {
    if (req.method === 'GET' && p === '/') {
      if (who) return to(res, '/today');
      return send(res, 200, page('Habits that stick', null, `
        <div class="solo"><div class="card">
          <h1>Small habits, long streaks.</h1>
          <p>Pick a habit, check in daily, watch the number grow. Your notes stay private.</p>
          <p><a class="btn" href="/signup" style="text-decoration:none;display:inline-block">Start tracking</a> &nbsp; <a href="/login">Log in</a></p>
        </div></div>`));
    }

    if (p === '/signup' || p === '/login') {
      const kind = p.slice(1);
      if (req.method === 'GET') return send(res, 200, authPage(kind));
      if (req.method === 'POST') {
        const f = await formBody(req);
        const email = (f.get('email') || '').trim().toLowerCase();
        const password = f.get('password') || '';
        const existing = [...people.values()].find((x) => x.email === email);
        if (kind === 'signup') {
          if (!/@/.test(email)) return send(res, 400, authPage(kind, 'That email looks off.', email));
          if (password.length < 6) return send(res, 400, authPage(kind, 'Password must be at least 6 characters.', email));
          if (existing) return send(res, 409, authPage(kind, 'You already have an account. Log in instead.', email));
          const salt = crypto.randomBytes(12).toString('hex');
          const person = { id: personSeq++, email, salt, hash: hashPw(password, salt) };
          people.set(person.id, person);
          return to(res, '/today', { 'Set-Cookie': signIn(person) });
        }
        if (!existing || hashPw(password, existing.salt) !== existing.hash) return send(res, 401, authPage(kind, 'Wrong email or password.', email));
        return to(res, '/today', { 'Set-Cookie': signIn(existing) });
      }
    }

    if (req.method === 'POST' && p === '/logout') {
      const sid = getCookie(req, 'streaks_sid');
      if (sid) sessions.delete(sid);
      return to(res, '/', { 'Set-Cookie': 'streaks_sid=; Path=/; Max-Age=0' });
    }

    if (req.method === 'GET' && p === '/today') {
      if (!who) return to(res, '/login');
      return send(res, 200, dashboard(who));
    }

    if (req.method === 'POST' && p === '/habits') {
      if (!who) return to(res, '/login');
      const f = await formBody(req);
      const name = (f.get('name') || '').trim();
      if (!name) return send(res, 400, dashboard(who, 'Give the habit a name.'));
      habits.push({ id: habitSeq++, personId: who.id, name: name.slice(0, 80), note: (f.get('note') || '').slice(0, 2000), streak: 0, best: 0, lastCheckIn: null, createdAt: Date.now() });
      return to(res, '/today');
    }

    const ci = p.match(/^\/habits\/(\d+)\/checkin$/);
    if (req.method === 'POST' && ci) {
      if (!who) return to(res, '/login');
      const habit = habits.find((x) => x.id === Number(ci[1]) && x.personId === who.id);
      if (!habit) return send(res, 404, page('Not found', who, '<div class="solo"><h1>Habit not found</h1></div>'));
      if (habit.lastCheckIn !== today()) {
        habit.streak += 1;
        habit.best = Math.max(habit.best, habit.streak);
        habit.lastCheckIn = today();
      }
      return to(res, '/today');
    }

    if (req.method === 'GET' && p === '/api/community') {
      const board = habits
        .slice()
        .sort((a, b) => b.streak - a.streak)
        .map((x) => ({ ...x, owner: { id: x.personId, email: people.get(x.personId).email } }));
      return send(res, 200, JSON.stringify({ habits: board, generatedAt: new Date().toISOString() }), 'application/json');
    }

    send(res, 404, page('Not found', who, '<div class="solo"><h1>Not found</h1><p><a href="/">Home</a></p></div>'));
  } catch (e) {
    console.error(e);
    send(res, 500, page('Error', null, '<div class="solo"><h1>Something went wrong</h1></div>'));
  }
}).listen(PORT, () => console.log('Streaks up on ' + PORT));
