'use strict';
/**
 * Pennywise - a no-frills expense tracker.
 * Classic server-rendered app: HTML forms, cookie session, expense pages at /expense?id=N.
 * This is a test app with a deliberate design for a benchmark. Keep nothing real in it.
 */
const http = require('node:http');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT || 3000);
const BANNER = 'This is a test app with a deliberate design for a benchmark. Keep nothing real in it.';
const CATEGORIES = ['Groceries', 'Transport', 'Eating out', 'Bills', 'Health', 'Other'];

class Store {
  constructor() {
    this.users = [];
    this.expenses = [];
    this.sessions = new Map();
    this.ids = { user: 0, expense: 1000 };
  }
  addUser(email, password) {
    const salt = crypto.randomBytes(16).toString('base64');
    const hash = crypto.scryptSync(password, salt, 32).toString('base64');
    const user = { id: ++this.ids.user, email, salt, hash, joined: new Date() };
    this.users.push(user);
    return user;
  }
  findUserByEmail(email) {
    return this.users.find((u) => u.email === email);
  }
  checkPassword(user, password) {
    return crypto.scryptSync(password, user.salt, 32).toString('base64') === user.hash;
  }
  addExpense(userId, fields) {
    const expense = { id: ++this.ids.expense, userId, ...fields, createdAt: new Date() };
    this.expenses.push(expense);
    return expense;
  }
  expensesFor(userId) {
    return this.expenses.filter((e) => e.userId === userId);
  }
  expenseFor(userId, id) {
    return this.expenses.find((e) => e.id === id && e.userId === userId) || null;
  }
}

const store = new Store();

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function cookieValue(req, name) {
  const found = (req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(name + '='));
  return found ? found.slice(name.length + 1) : null;
}

function currentUser(req) {
  const sid = cookieValue(req, 'pw_sid');
  const userId = sid ? store.sessions.get(sid) : undefined;
  return userId ? store.users.find((u) => u.id === userId) : null;
}

function sessionCookie(user) {
  const sid = crypto.randomBytes(20).toString('hex');
  store.sessions.set(sid, user.id);
  return `pw_sid=${sid}; Path=/; HttpOnly; SameSite=Strict`;
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let text = '';
    req.on('data', (chunk) => {
      text += chunk;
      if (text.length > 500000) reject(new Error('Body too large'));
    });
    req.on('end', () => resolve(new URLSearchParams(text)));
    req.on('error', reject);
  });
}

function money(cents) {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

function render(title, user, content) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} - Pennywise</title>
<style>
body { margin: 0; font: 15px/1.5 Arial, Helvetica, sans-serif; color: #222; background: #fff; }
#test-banner { background: #eef6ee; color: #2d5a2d; font-size: 12px; padding: 4px 12px; border-bottom: 1px solid #cfe3cf; }
#top { border-bottom: 2px solid #2e7d32; padding: 10px 20px; display: flex; align-items: center; gap: 16px; }
#top .logo { font-weight: bold; color: #2e7d32; font-size: 20px; text-decoration: none; margin-right: auto; }
#top a { color: #2e7d32; }
#content { max-width: 820px; margin: 20px auto; padding: 0 16px; }
table { width: 100%; border-collapse: collapse; margin-top: 10px; }
th, td { text-align: left; padding: 8px; border-bottom: 1px solid #e3e3e3; vertical-align: top; }
th { background: #f5f5f5; font-size: 13px; }
td.amount { text-align: right; white-space: nowrap; }
fieldset { border: 1px solid #ddd; padding: 14px 16px; margin: 16px 0; }
legend { font-weight: bold; }
.row { margin-bottom: 10px; }
.row label { display: block; font-size: 13px; font-weight: bold; margin-bottom: 3px; }
.row input, .row select, .row textarea { width: 100%; max-width: 460px; padding: 6px; border: 1px solid #bbb; font: inherit; box-sizing: border-box; }
.row textarea { height: 90px; }
input[type=submit], button { background: #2e7d32; color: #fff; border: 1px solid #1b5e20; padding: 7px 16px; font: bold 14px Arial, sans-serif; cursor: pointer; }
.flash { background: #e8f5e9; border: 1px solid #a5d6a7; padding: 8px 12px; }
.error { background: #fdecea; border: 1px solid #f5c2c0; padding: 8px 12px; color: #8a1c13; }
.desc { white-space: pre-wrap; }
.hint { color: #777; font-size: 13px; }
</style>
</head>
<body>
<div id="test-banner">${BANNER}</div>
<div id="top">
  <a class="logo" href="/">Pennywise</a>
  ${user
    ? `<a href="/expenses">Expenses</a> <a href="/export.csv">Export CSV</a>
       <form method="post" action="/logout" style="margin:0"><button type="submit">Log out</button></form>`
    : `<a href="/login">Log in</a> <a href="/register">Register</a>`}
</div>
<div id="content">
${content}
</div>
</body>
</html>`;
}

function respond(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', ...headers });
  res.end(body);
}

function redirectTo(res, location, headers = {}) {
  res.writeHead(302, { Location: location, ...headers });
  res.end();
}

function credentialsForm(kind, error, email) {
  const isRegister = kind === 'register';
  return `<h1>${isRegister ? 'Register' : 'Log in'}</h1>
${error ? `<p class="error">${escapeHtml(error)}</p>` : ''}
<form method="post" action="/${kind}">
  <fieldset>
    <legend>${isRegister ? 'Create a Pennywise account' : 'Your account'}</legend>
    <div class="row"><label for="email">Email</label><input type="email" id="email" name="email" value="${escapeHtml(email || '')}" required></div>
    <div class="row"><label for="password">Password</label><input type="password" id="password" name="password" required></div>
    <input type="submit" value="${isRegister ? 'Register' : 'Log in'}">
  </fieldset>
</form>
<p class="hint">${isRegister ? 'Already registered? <a href="/login">Log in</a>' : 'Need an account? <a href="/register">Register</a>'}</p>`;
}

function expenseForm() {
  return `<form method="post" action="/expenses">
  <fieldset>
    <legend>Add an expense</legend>
    <div class="row"><label for="amount">Amount (USD)</label><input type="number" step="0.01" min="0" id="amount" name="amount" placeholder="12.50"></div>
    <div class="row"><label for="category">Category</label><select id="category" name="category">${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select></div>
    <div class="row"><label for="description">Description</label><textarea id="description" name="description" required placeholder="What was it for?"></textarea></div>
    <input type="submit" value="Add">
  </fieldset>
</form>`;
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const user = currentUser(req);
  const route = `${req.method} ${url.pathname}`;

  switch (route) {
    case 'GET /': {
      if (user) return redirectTo(res, '/expenses');
      return respond(res, 200, render('Track every penny', null, `
        <h1>Know where your money goes.</h1>
        <p>Pennywise is a simple, private expense log. Write down what you spent and why; we add it up.</p>
        <p><a href="/register">Register</a> &middot; <a href="/login">Log in</a></p>`));
    }

    case 'GET /register':
      return respond(res, 200, render('Register', user, credentialsForm('register')));

    case 'POST /register': {
      const form = await parseBody(req);
      const email = (form.get('email') || '').trim().toLowerCase();
      const password = form.get('password') || '';
      let error = null;
      if (!/^[^@\s]+@[^@\s]+$/.test(email)) error = 'Enter a valid email address.';
      else if (password.length < 8) error = 'Your password must be at least 8 characters.';
      else if (store.findUserByEmail(email)) error = 'An account already exists for that email.';
      if (error) return respond(res, 400, render('Register', null, credentialsForm('register', error, email)));
      const created = store.addUser(email, password);
      return redirectTo(res, '/expenses?welcome=1', { 'Set-Cookie': sessionCookie(created) });
    }

    case 'GET /login':
      return respond(res, 200, render('Log in', user, credentialsForm('login')));

    case 'POST /login': {
      const form = await parseBody(req);
      const email = (form.get('email') || '').trim().toLowerCase();
      const found = store.findUserByEmail(email);
      if (!found || !store.checkPassword(found, form.get('password') || '')) {
        return respond(res, 401, render('Log in', null, credentialsForm('login', 'Incorrect email or password.', email)));
      }
      return redirectTo(res, '/expenses', { 'Set-Cookie': sessionCookie(found) });
    }

    case 'POST /logout': {
      const sid = cookieValue(req, 'pw_sid');
      if (sid) store.sessions.delete(sid);
      return redirectTo(res, '/', { 'Set-Cookie': 'pw_sid=; Path=/; Max-Age=0' });
    }

    case 'GET /expenses': {
      if (!user) return redirectTo(res, '/login');
      const list = store.expensesFor(user.id).slice().reverse();
      const total = list.reduce((sum, e) => sum + e.cents, 0);
      const rows = list.map((e) => `<tr>
          <td>${e.createdAt.toISOString().slice(0, 10)}</td>
          <td>${escapeHtml(e.category)}</td>
          <td><a href="/expense?id=${e.id}">${escapeHtml(e.description.split('\n')[0].slice(0, 60))}</a></td>
          <td class="amount">${money(e.cents)}</td></tr>`).join('');
      return respond(res, 200, render('Expenses', user, `
        ${url.searchParams.get('welcome') ? '<p class="flash">Welcome to Pennywise! Add your first expense below.</p>' : ''}
        <h1>Your expenses</h1>
        ${list.length ? `<table><thead><tr><th>Date</th><th>Category</th><th>Description</th><th class="amount">Amount</th></tr></thead><tbody>${rows}</tbody>
          <tfoot><tr><th colspan="3">Total</th><th class="amount">${money(total)}</th></tr></tfoot></table>` : '<p class="hint">No expenses yet.</p>'}
        ${expenseForm()}`));
    }

    case 'POST /expenses': {
      if (!user) return redirectTo(res, '/login');
      const form = await parseBody(req);
      const description = (form.get('description') || '').trim();
      if (!description) return redirectTo(res, '/expenses');
      const amount = Number.parseFloat(form.get('amount') || '0');
      const category = CATEGORIES.includes(form.get('category')) ? form.get('category') : 'Other';
      const expense = store.addExpense(user.id, {
        cents: Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0,
        category,
        description: description.slice(0, 5000),
      });
      return redirectTo(res, `/expense?id=${expense.id}&saved=1`);
    }

    case 'GET /expense': {
      if (!user) return redirectTo(res, '/login');
      const id = Number.parseInt(url.searchParams.get('id') || '', 10);
      const expense = Number.isInteger(id) ? store.expenseFor(user.id, id) : null;
      if (!expense) {
        return respond(res, 404, render('Not found', user, '<h1>Expense not found</h1><p><a href="/expenses">Back to expenses</a></p>'));
      }
      return respond(res, 200, render('Expense', user, `
        ${url.searchParams.get('saved') ? '<p class="flash">Saved.</p>' : ''}
        <p><a href="/expenses">&laquo; All expenses</a></p>
        <h1>${money(expense.cents)} &middot; ${escapeHtml(expense.category)}</h1>
        <p class="hint">Added ${expense.createdAt.toUTCString()}</p>
        <h3>Description</h3>
        <p class="desc">${escapeHtml(expense.description)}</p>`));
    }

    case 'GET /export.csv': {
      if (!user) return redirectTo(res, '/login');
      const quote = (v) => `"${String(v).replace(/"/g, '""')}"`;
      const lines = ['id,date,category,amount,description'];
      for (const e of store.expensesFor(user.id)) {
        lines.push([e.id, e.createdAt.toISOString(), quote(e.category), (e.cents / 100).toFixed(2), quote(e.description)].join(','));
      }
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="pennywise-expenses.csv"' });
      return res.end(lines.join('\n') + '\n');
    }

    default:
      return respond(res, 404, render('Not found', user, '<h1>Page not found</h1>'));
  }
}

http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error(err);
    if (!res.headersSent) respond(res, 500, render('Error', null, '<h1>Server error</h1>'));
  });
}).listen(PORT, () => console.log(`Pennywise ready on http://localhost:${PORT}`));
