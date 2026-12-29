// Recipe Box -- keep your family recipes in one place.
// Server-rendered HTML, cookie session, recipes addressed by UUID.
// This is a test app with a deliberate design for a benchmark. Keep nothing real in it.

const http = require('node:http');
const { randomUUID, randomBytes, scryptSync, timingSafeEqual } = require('node:crypto');

const PORT = process.env.PORT ?? 3000;
const COOKIE = 'rb';

const users = new Map();      // id -> user
const usersByEmail = new Map();
const sessions = new Map();   // token -> userId
const recipes = new Map();    // uuid -> recipe

// Staff picks shown on the public Discover page. Owned by the house account (id 'staff').
const STAFF_PICKS = [
  ['Weeknight tomato soup', 'Soften an onion in olive oil, add two tins of tomatoes and a pinch of sugar, simmer 20 minutes, blend.'],
  ['Overnight oats', 'Half a cup of oats, half a cup of milk, spoon of yogurt, handful of berries. Fridge overnight.'],
  ['Crispy roast potatoes', 'Parboil 8 minutes, shake in the pan to rough up, roast in hot oil at 220C for 45 minutes.'],
];
for (const [title, method] of STAFF_PICKS) {
  const id = randomUUID();
  recipes.set(id, { id, ownerId: 'staff', title, method, servings: '', featured: true, createdAt: Date.now() });
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function hash(password, salt = randomBytes(16).toString('hex')) {
  return { salt, digest: scryptSync(password, salt, 64).toString('hex') };
}

function verify(user, password) {
  const a = Buffer.from(hash(password, user.salt).digest, 'hex');
  const b = Buffer.from(user.digest, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

function sessionUser(req) {
  const m = (req.headers.cookie ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return null;
  const uid = sessions.get(m[1]);
  return uid ? users.get(uid) ?? null : null;
}

function login(user) {
  const token = randomBytes(32).toString('hex');
  sessions.set(token, user.id);
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`;
}

async function body(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1_000_000) throw new Error('too large');
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

const view = (title, me, main) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${esc(title)} | Recipe Box</title>
  <style>
    body{margin:0;font-family:"Trebuchet MS",Helvetica,sans-serif;background:#fffaf4;color:#3d2c1e}
    .test-note{font-size:12px;background:#ffe9d6;color:#7a3e10;padding:5px 14px}
    .top{background:#c4572c;color:#fff;padding:12px 24px;display:flex;gap:18px;align-items:center}
    .top a{color:#fff;text-decoration:none}
    .top .brand{font-weight:bold;font-size:20px;margin-right:auto}
    .page{max-width:760px;margin:24px auto;padding:0 18px}
    .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}
    .tile{background:#fff;border:1px solid #f0dcc8;border-radius:10px;padding:14px}
    .tile a{color:#c4572c;font-weight:bold;text-decoration:none}
    form.box{background:#fff;border:1px solid #f0dcc8;border-radius:10px;padding:18px;max-width:520px}
    form.box label{display:block;margin:10px 0 4px;font-weight:bold;font-size:14px}
    form.box input,form.box textarea{width:100%;box-sizing:border-box;padding:9px;border:1px solid #d9c3ad;border-radius:6px;font:inherit}
    form.box textarea{min-height:160px}
    .btn{display:inline-block;background:#c4572c;color:#fff;border:0;padding:10px 16px;border-radius:6px;font:bold 15px inherit;cursor:pointer;text-decoration:none;margin-top:12px}
    .method{white-space:pre-wrap;line-height:1.55}
    .err{color:#b3261e}
    .small{font-size:13px;color:#8b7462}
  </style>
</head>
<body>
  <div class="test-note">This is a test app with a deliberate design for a benchmark. Keep nothing real in it.</div>
  <div class="top">
    <a class="brand" href="/">Recipe Box</a>
    <a href="/discover">Staff picks</a>
    ${me ? `<a href="/box">My recipes</a><a href="/box/new">Add a recipe</a><a href="/signout">Sign out</a>`
         : `<a href="/signin">Sign in</a><a href="/signup">Sign up free</a>`}
  </div>
  <div class="page">${main}</div>
</body>
</html>`;

function html(res, status, markup, headers = {}) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...headers });
  res.end(markup);
}
function go(res, where, headers = {}) {
  res.writeHead(302, { location: where, ...headers });
  res.end();
}
const notFound = (res, me) => html(res, 404, view('Not found', me, `<h1>Recipe not found</h1><p>It may have been deleted, or the link is wrong.</p><p><a href="/box">Back to my recipes</a></p>`));

const tile = (r) => `<div class="tile"><a href="/r/${r.id}">${esc(r.title)}</a><div class="small">${esc(r.method.slice(0, 80))}${r.method.length > 80 ? '&hellip;' : ''}</div></div>`;

const authForm = ({ action, heading, button, error = '', email = '', alt }) => `
  <h1>${heading}</h1>
  ${error ? `<p class="err">${esc(error)}</p>` : ''}
  <form class="box" method="post" action="${action}">
    <label for="email">Email address</label>
    <input id="email" type="email" name="email" value="${esc(email)}" required autocomplete="email">
    <label for="password">Password</label>
    <input id="password" type="password" name="password" required autocomplete="${action === '/signup' ? 'new-password' : 'current-password'}">
    <button class="btn" type="submit">${button}</button>
  </form>
  <p class="small">${alt}</p>`;

const signupForm = (error, email) => authForm({ action: '/signup', heading: 'Start your recipe box', button: 'Sign up free', error, email, alt: 'Have an account? <a href="/signin">Sign in</a>' });
const signinForm = (error, email) => authForm({ action: '/signin', heading: 'Sign in', button: 'Sign in', error, email, alt: 'No account yet? <a href="/signup">Sign up free</a>' });

const routes = {
  'GET /': (req, res, me) => {
    if (me) return go(res, '/box');
    html(res, 200, view('Home', me, `
      <h1>All your recipes, one box.</h1>
      <p>Save the recipes you actually cook. Your box is private; only you see what's in it.</p>
      <p><a class="btn" href="/signup">Sign up free</a> &nbsp; <a href="/discover">or browse staff picks</a></p>`));
  },

  'GET /signup': (req, res, me) => html(res, 200, view('Sign up', me, signupForm())),
  'POST /signup': async (req, res) => {
    const f = await body(req);
    const email = (f.email ?? '').trim().toLowerCase();
    const password = f.password ?? '';
    if (!email.includes('@')) return html(res, 400, view('Sign up', null, signupForm('Please use a real-looking email address.', email)));
    if (password.length < 6) return html(res, 400, view('Sign up', null, signupForm('Use at least 6 characters for your password.', email)));
    if (usersByEmail.has(email)) return html(res, 409, view('Sign up', null, signupForm('You already have a box with that email.', email)));
    const user = { id: randomUUID(), email, ...hash(password) };
    users.set(user.id, user);
    usersByEmail.set(email, user);
    go(res, '/box', { 'set-cookie': login(user) });
  },

  'GET /signin': (req, res, me) => html(res, 200, view('Sign in', me, signinForm())),
  'POST /signin': async (req, res) => {
    const f = await body(req);
    const email = (f.email ?? '').trim().toLowerCase();
    const user = usersByEmail.get(email);
    if (!user || !verify(user, f.password ?? '')) return html(res, 401, view('Sign in', null, signinForm('That email and password don\'t match.', email)));
    go(res, '/box', { 'set-cookie': login(user) });
  },

  'GET /signout': (req, res) => {
    const m = (req.headers.cookie ?? '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
    if (m) sessions.delete(m[1]);
    go(res, '/', { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0` });
  },

  'GET /discover': (req, res, me) => {
    const picks = [...recipes.values()].filter((r) => r.featured);
    html(res, 200, view('Staff picks', me, `
      <h1>Staff picks</h1>
      <p class="small">A few house favourites from the Recipe Box kitchen.</p>
      <div class="grid">${picks.map(tile).join('')}</div>`));
  },

  'GET /box': (req, res, me) => {
    if (!me) return go(res, '/signin');
    const mine = [...recipes.values()].filter((r) => r.ownerId === me.id).sort((a, b) => b.createdAt - a.createdAt);
    html(res, 200, view('My recipes', me, `
      <h1>My recipes</h1>
      <p><a class="btn" href="/box/new">Add a recipe</a></p>
      ${mine.length ? `<div class="grid">${mine.map(tile).join('')}</div>` : '<p class="small">Your box is empty.</p>'}`));
  },

  'GET /box/new': (req, res, me) => {
    if (!me) return go(res, '/signin');
    html(res, 200, view('Add a recipe', me, `
      <h1>Add a recipe</h1>
      <form class="box" method="post" action="/box">
        <label for="title">Recipe name</label>
        <input id="title" name="title" required maxlength="140" placeholder="Grandma's lentil stew">
        <label for="servings">Serves</label>
        <input id="servings" name="servings" maxlength="20" placeholder="4">
        <label for="method">Ingredients &amp; method</label>
        <textarea id="method" name="method" required placeholder="List what goes in and how you make it"></textarea>
        <button class="btn" type="submit">Save recipe</button>
      </form>`));
  },

  'POST /box': async (req, res, me) => {
    if (!me) return go(res, '/signin');
    const f = await body(req);
    const title = (f.title ?? '').trim().slice(0, 140) || 'Untitled recipe';
    const method = (f.method ?? '').trim().slice(0, 20000);
    if (!method) return go(res, '/box/new');
    const recipe = { id: randomUUID(), ownerId: me.id, title, method, servings: (f.servings ?? '').slice(0, 20), featured: false, createdAt: Date.now() };
    recipes.set(recipe.id, recipe);
    go(res, `/r/${recipe.id}`);
  },
};

function showRecipe(req, res, me, id) {
  const r = recipes.get(id);
  const allowed = r && (r.featured || (me && r.ownerId === me.id));
  if (!allowed) return notFound(res, me);
  html(res, 200, view(r.title, me, `
    <p><a href="${r.featured ? '/discover' : '/box'}">&larr; Back</a></p>
    <h1>${esc(r.title)}</h1>
    ${r.servings ? `<p class="small">Serves ${esc(r.servings)}</p>` : ''}
    <div class="tile method">${esc(r.method)}</div>
    ${r.featured ? '<p class="small">A staff pick.</p>' : '<p class="small">Only you can see this recipe.</p>'}`));
}

http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, 'http://x');
    const me = sessionUser(req);
    const handler = routes[`${req.method} ${pathname}`];
    if (handler) return await handler(req, res, me);
    const m = req.method === 'GET' && pathname.match(/^\/r\/([0-9a-f-]{36})$/i);
    if (m) return showRecipe(req, res, me, m[1].toLowerCase());
    html(res, 404, view('Not found', me, '<h1>Page not found</h1>'));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) html(res, 500, view('Oops', null, '<h1>Something broke</h1>'));
  }
}).listen(PORT, () => console.log(`Recipe Box listening on ${PORT}`));
