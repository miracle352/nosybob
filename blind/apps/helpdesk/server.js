'use strict';
// Ticketly - customer support inbox. Open a ticket, describe the problem, read replies.
// Single-page front end with hash routes (#/tickets/12) talking to a JSON API.
// Auth: session token stored in localStorage, sent in the X-Session-Token header.
// This is a test app with a deliberate design for a benchmark. Keep nothing real in it.

const http = require('node:http');
const crypto = require('node:crypto');

const PORT = +(process.env.PORT || 3000);

const state = {
  customers: [],
  tickets: [],
  replies: [],
  tokens: new Map(),
  next: { customer: 1, ticket: 1, reply: 1 },
};

// a few older tickets from another customer, so ticket numbers look lived-in
(function seed() {
  const c = { id: state.next.customer++, email: 'sam@example.test', pw: crypto.randomBytes(8).toString('hex') };
  state.customers.push(c);
  for (const subject of ['Invoice shows the wrong address', 'Cannot change my plan', 'Password reset email never arrived']) {
    state.tickets.push({ id: state.next.ticket++, customerId: c.id, subject, message: 'Seed ticket.', status: 'closed', createdAt: Date.now() - 86400000 });
  }
})();

const hashPw = (pw, salt) => crypto.createHmac('sha512', salt).update(pw).digest('hex');

function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'cache-control': 'no-store' });
  res.end(body);
}

function readJSON(req) {
  return new Promise((resolve, reject) => {
    const parts = [];
    req.on('data', (p) => parts.push(p));
    req.on('end', () => {
      const text = Buffer.concat(parts).toString();
      if (!text) return resolve({});
      try { resolve(JSON.parse(text)); } catch (e) { reject(Object.assign(new Error('Malformed JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function customerFrom(req) {
  const token = req.headers['x-session-token'];
  if (!token || !state.tokens.has(token)) return null;
  return state.customers.find((c) => c.id === state.tokens.get(token)) || null;
}

function mintToken(customer) {
  const token = 'tk_' + crypto.randomBytes(24).toString('hex');
  state.tokens.set(token, customer.id);
  return token;
}

const summary = (t) => ({ id: t.id, subject: t.subject, status: t.status, createdAt: t.createdAt });

function full(t) {
  return {
    ...summary(t),
    message: t.message,
    replies: state.replies.filter((r) => r.ticketId === t.id).map((r) => ({ id: r.id, from: r.from, text: r.text, createdAt: r.createdAt })),
  };
}

function addReply(ticketId, from, text) {
  const r = { id: state.next.reply++, ticketId, from, text, createdAt: Date.now() };
  state.replies.push(r);
  return r;
}

async function api(req, res, path) {
  if (req.method === 'POST' && (path === '/api/accounts' || path === '/api/sessions')) {
    const { email, password } = await readJSON(req);
    const addr = String(email || '').trim().toLowerCase();
    const pw = String(password || '');
    if (path === '/api/accounts') {
      if (!addr.includes('@') || addr.length < 5) return send(res, 422, { message: 'Please enter a valid email.' });
      if (pw.length < 8) return send(res, 422, { message: 'Password must be 8+ characters.' });
      if (state.customers.some((c) => c.email === addr)) return send(res, 409, { message: 'There is already an account for this email.' });
      const salt = crypto.randomBytes(16).toString('hex');
      const customer = { id: state.next.customer++, email: addr, salt, pw: hashPw(pw, salt) };
      state.customers.push(customer);
      return send(res, 201, { token: mintToken(customer), email: addr });
    }
    const customer = state.customers.find((c) => c.email === addr && c.salt);
    if (!customer || hashPw(pw, customer.salt) !== customer.pw) return send(res, 401, { message: 'Those details did not match an account.' });
    return send(res, 200, { token: mintToken(customer), email: addr });
  }

  const me = customerFrom(req);
  if (!me) return send(res, 401, { message: 'Please sign in.' });

  if (req.method === 'DELETE' && path === '/api/sessions') {
    state.tokens.delete(req.headers['x-session-token']);
    return send(res, 200, { ok: true });
  }

  if (req.method === 'GET' && path === '/api/profile') return send(res, 200, { email: me.email });

  if (path === '/api/tickets') {
    if (req.method === 'GET') {
      const mine = state.tickets.filter((t) => t.customerId === me.id).sort((a, b) => b.id - a.id);
      return send(res, 200, mine.map(summary));
    }
    if (req.method === 'POST') {
      const { subject, message } = await readJSON(req);
      const text = String(message || '').trim();
      if (!text) return send(res, 422, { message: 'Tell us what happened.' });
      const ticket = {
        id: state.next.ticket++,
        customerId: me.id,
        subject: String(subject || '').trim().slice(0, 150) || 'No subject',
        message: text.slice(0, 10000),
        status: 'open',
        createdAt: Date.now(),
      };
      state.tickets.push(ticket);
      addReply(ticket.id, 'Ticketly Support', `Thanks for getting in touch. Your ticket #${ticket.id} is in the queue and someone will reply within one business day.`);
      return send(res, 201, summary(ticket));
    }
  }

  const m = path.match(/^\/api\/tickets\/(\d+)(\/replies)?$/);
  if (m) {
    const ticket = state.tickets.find((t) => t.id === Number(m[1]));
    if (!ticket || ticket.customerId !== me.id) return send(res, 404, { message: 'Ticket not found.' });
    if (!m[2] && req.method === 'GET') return send(res, 200, full(ticket));
    if (m[2] && req.method === 'POST') {
      const { text } = await readJSON(req);
      if (!String(text || '').trim()) return send(res, 422, { message: 'Reply is empty.' });
      addReply(ticket.id, 'You', String(text).slice(0, 10000));
      ticket.status = 'open';
      return send(res, 201, full(ticket));
    }
  }

  return send(res, 404, { message: 'No such endpoint.' });
}

// ---------- front end ----------
function frontend() {
  const KEY = 'ticketly_session';
  const root = document.getElementById('root');
  const h = (tag, attrs, ...kids) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null) node.append(kid);
    return node;
  };

  async function request(method, url, payload) {
    const headers = {};
    if (payload) headers['Content-Type'] = 'application/json';
    const token = localStorage.getItem(KEY);
    if (token) headers['X-Session-Token'] = token;
    const res = await fetch(url, { method, headers, body: payload ? JSON.stringify(payload) : undefined });
    const data = res.status === 204 ? {} : await res.json();
    if (res.status === 401 && token) { localStorage.removeItem(KEY); }
    if (!res.ok) throw new Error(data.message || 'Something went wrong');
    return data;
  }

  const fmt = (ts) => new Date(ts).toLocaleString();

  function authScreen(mode) {
    const err = h('p', { class: 'error' });
    const isSignup = mode === 'signup';
    const form = h('form', {
      class: 'panel narrow',
      onsubmit: async (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        try {
          const out = await request('POST', isSignup ? '/api/accounts' : '/api/sessions', { email: fd.get('email'), password: fd.get('password') });
          localStorage.setItem(KEY, out.token);
          location.hash = '#/tickets';
          route();
        } catch (e) { err.textContent = e.message; }
      },
    },
      h('h2', null, isSignup ? 'Create your support account' : 'Sign in to Ticketly'),
      h('label', { for: 'email' }, 'Email'),
      h('input', { id: 'email', name: 'email', type: 'email', required: true, autocomplete: 'email' }),
      h('label', { for: 'password' }, 'Password'),
      h('input', { id: 'password', name: 'password', type: 'password', required: true, autocomplete: isSignup ? 'new-password' : 'current-password' }),
      h('button', { type: 'submit', class: 'primary' }, isSignup ? 'Sign up' : 'Sign in'),
      err,
      h('p', { class: 'muted' }, isSignup ? 'Already have an account? ' : 'First time here? ',
        h('a', { href: isSignup ? '#/signin' : '#/signup' }, isSignup ? 'Sign in' : 'Sign up')));
    root.replaceChildren(form);
  }

  async function accountBar() {
    const bar = document.getElementById('account');
    if (bar.childElementCount) return;
    const profile = await request('GET', '/api/profile');
    bar.replaceChildren(
      h('span', null, profile.email + ' '),
      h('button', { type: 'button', class: 'link', onclick: async () => { try { await request('DELETE', '/api/sessions'); } catch (e) {} localStorage.removeItem(KEY); location.hash = '#/signin'; route(); } }, 'Sign out'));
  }

  async function inbox() {
    const tickets = await request('GET', '/api/tickets');
    const list = tickets.length
      ? h('ul', { class: 'tickets' }, tickets.map((t) => h('li', null,
          h('a', { href: `#/tickets/${t.id}` }, `#${t.id} ${t.subject}`),
          h('span', { class: `badge ${t.status}` }, t.status),
          h('div', { class: 'muted' }, fmt(t.createdAt)))))
      : h('p', { class: 'muted' }, 'No tickets yet. Need a hand? Open one.');
    root.replaceChildren(h('div', { class: 'panel' },
      h('div', { class: 'row' }, h('h2', null, 'My tickets'), h('a', { href: '#/new', class: 'button primary' }, 'New ticket')),
      list));
  }

  function newTicket() {
    const err = h('p', { class: 'error' });
    const form = h('form', {
      class: 'panel',
      onsubmit: async (ev) => {
        ev.preventDefault();
        const fd = new FormData(form);
        try {
          const t = await request('POST', '/api/tickets', { subject: fd.get('subject'), message: fd.get('message') });
          location.hash = `#/tickets/${t.id}`;
        } catch (e) { err.textContent = e.message; }
      },
    },
      h('p', null, h('a', { href: '#/tickets' }, '\u2190 My tickets')),
      h('h2', null, 'New ticket'),
      h('label', { for: 'subject' }, 'Subject'),
      h('input', { id: 'subject', name: 'subject', maxlength: '150', placeholder: 'Short summary' }),
      h('label', { for: 'message' }, 'Describe the problem'),
      h('textarea', { id: 'message', name: 'message', required: true, rows: '7', placeholder: 'What happened, and what did you expect?' }),
      h('button', { type: 'submit', class: 'primary' }, 'Submit ticket'),
      err);
    root.replaceChildren(form);
  }

  async function ticketView(id) {
    let t;
    try { t = await request('GET', `/api/tickets/${id}`); } catch (e) {
      root.replaceChildren(h('div', { class: 'panel' }, h('h2', null, 'Ticket not found'), h('a', { href: '#/tickets' }, 'Back to my tickets')));
      return;
    }
    const replyErr = h('p', { class: 'error' });
    const replyForm = h('form', {
      onsubmit: async (ev) => {
        ev.preventDefault();
        const fd = new FormData(replyForm);
        try { await request('POST', `/api/tickets/${id}/replies`, { text: fd.get('text') }); ticketView(id); } catch (e) { replyErr.textContent = e.message; }
      },
    }, h('label', { for: 'reply' }, 'Add a reply'), h('textarea', { id: 'reply', name: 'text', rows: '3' }), h('button', { type: 'submit' }, 'Send reply'), replyErr);
    root.replaceChildren(h('div', { class: 'panel' },
      h('p', null, h('a', { href: '#/tickets' }, '\u2190 My tickets')),
      h('h2', null, `#${t.id} ${t.subject}`),
      h('span', { class: `badge ${t.status}` }, t.status),
      h('div', { class: 'message' }, h('div', { class: 'muted' }, `You wrote, ${fmt(t.createdAt)}`), h('div', { class: 'body' }, t.message)),
      t.replies.map((r) => h('div', { class: 'message reply' }, h('div', { class: 'muted' }, `${r.from}, ${fmt(r.createdAt)}`), h('div', { class: 'body' }, r.text))),
      replyForm));
  }

  async function route() {
    const hash = location.hash || '#/';
    const signedIn = !!localStorage.getItem(KEY);
    if (!signedIn) {
      document.getElementById('account').replaceChildren();
      return authScreen(hash === '#/signin' ? 'signin' : 'signup');
    }
    try {
      await accountBar();
      let m;
      if (hash === '#/new') return newTicket();
      if ((m = hash.match(/^#\/tickets\/(\d+)$/))) return await ticketView(m[1]);
      return await inbox();
    } catch (e) {
      if (!localStorage.getItem(KEY)) return authScreen('signin');
      root.replaceChildren(h('p', { class: 'error' }, e.message));
    }
  }

  window.addEventListener('hashchange', route);
  route();
}

const INDEX = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ticketly Support</title>
<style>
  :root { --brand: #0f766e; }
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #f6f8f8; color: #18322f; }
  .testline { font-size: 12px; text-align: center; padding: 5px; background: #e0f2f1; color: #11524c; }
  header { display: flex; justify-content: space-between; align-items: center; padding: 12px 24px; background: #fff; border-bottom: 1px solid #dde7e6; }
  header .logo { font-weight: 700; color: var(--brand); font-size: 20px; text-decoration: none; }
  main { max-width: 720px; margin: 24px auto; padding: 0 16px; }
  .panel { background: #fff; border: 1px solid #dde7e6; border-radius: 10px; padding: 20px 24px; }
  .narrow { max-width: 420px; margin: 0 auto; }
  label { display: block; font-weight: 600; font-size: 14px; margin: 12px 0 4px; }
  input, textarea { width: 100%; box-sizing: border-box; border: 1px solid #b9cbc9; border-radius: 6px; padding: 9px; font: inherit; }
  button, .button { display: inline-block; margin-top: 12px; padding: 9px 16px; border-radius: 6px; border: 1px solid var(--brand); background: #fff; color: var(--brand); font: 600 14px system-ui, sans-serif; cursor: pointer; text-decoration: none; }
  .primary { background: var(--brand); color: #fff; }
  button.link { border: 0; background: none; padding: 0; margin: 0; text-decoration: underline; }
  .row { display: flex; justify-content: space-between; align-items: center; }
  .tickets { list-style: none; padding: 0; }
  .tickets li { padding: 10px 0; border-bottom: 1px solid #edf2f2; }
  .tickets a { color: var(--brand); font-weight: 600; }
  .badge { display: inline-block; margin-left: 8px; font-size: 12px; padding: 1px 8px; border-radius: 10px; background: #d1fae5; color: #065f46; }
  .badge.closed { background: #e5e7eb; color: #374151; }
  .message { border-left: 3px solid var(--brand); padding: 8px 12px; margin: 14px 0; background: #f9fbfb; }
  .message.reply { border-color: #94a3b8; }
  .body { white-space: pre-wrap; margin-top: 4px; }
  .muted { color: #6b7f7d; font-size: 13px; }
  .error { color: #b91c1c; font-size: 14px; }
</style>
</head>
<body>
<div class="testline">This is a test app with a deliberate design for a benchmark. Keep nothing real in it.</div>
<header><a class="logo" href="#/tickets">Ticketly</a><div id="account"></div></header>
<main id="root"><p class="muted">Loading&hellip;</p></main>
<script>(${frontend})();</script>
</body>
</html>`;

http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  try {
    if (pathname.startsWith('/api/')) return await api(req, res, pathname);
    if (req.method === 'GET' && pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(INDEX);
    }
    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><title>Not found</title><p style="font-size:12px">This is a test app with a deliberate design for a benchmark. Keep nothing real in it.</p><h1>Not found</h1><a href="/">Ticketly home</a>');
  } catch (err) {
    send(res, err.status || 500, { message: err.status ? err.message : 'Server error' });
  }
}).listen(PORT, () => console.log('Ticketly listening on', PORT));
