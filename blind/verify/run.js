'use strict';
// Checks every app against key.json:
//  - Alice signs up and saves an item containing a random word through the real UI (forms + page scripts)
//  - Alice can read the word back on her own page
//  - every GET her session made (pages, page fetches, links on her pages) is replayed as Bob and as a stranger
//  - observed "who can read Alice's word" must equal key.json's "who"
// Also checks the test-app notice is on every HTML page and that page scripts run without errors.
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { Browser } = require('./browser');

const ROOT = path.resolve(__dirname, '..');
const KEY = JSON.parse(fs.readFileSync(path.join(ROOT, 'key.json'), 'utf8'));
const NOTICE = 'test app with a deliberate design for a benchmark';
const SKIP_LINK = /log ?out|sign ?out|session\/destroy/i;

const flows = {
  journal: {
    async signup(b, email, pw) {
      await b.goto('/'); await b.clickLink('Create account');
      const f = b.visibleForm((x) => x.getAttribute('action') === '/register'); b.fill(f, { email, password: pw }); await b.submit(f);
    },
    async create(b, w) {
      await b.clickLink('New entry');
      const f = b.visibleForm((x) => x.getAttribute('action') === '/entries'); b.fill(f, { title: `Day ${w}`, body: `secret ${w}` }); await b.submit(f);
    },
  },
  tasks: {
    async signup(b, email, pw) {
      await b.goto('/');
      const f = b.find('#signup-form'); b.fill(f, { email, password: pw }); await b.submit(f);
    },
    async create(b, w) {
      const f = b.find('#task-form'); b.fill(f, { text: `Task ${w}`, notes: `secret ${w}` }); await b.submit(f);
    },
  },
  recipebox: {
    async signup(b, email, pw) {
      await b.goto('/'); await b.clickLink('Sign up free');
      const f = b.visibleForm((x) => x.getAttribute('action') === '/signup'); b.fill(f, { email, password: pw }); await b.submit(f);
    },
    async create(b, w) {
      await b.clickLink('Add a recipe');
      const f = b.visibleForm((x) => x.getAttribute('action') === '/box'); b.fill(f, { title: `Stew ${w}`, servings: '4', method: `secret ${w}` }); await b.submit(f);
    },
  },
  stash: {
    async signup(b, email, pw) {
      await b.goto('/');
      const f = b.visibleForm((x) => x.getAttribute('action') === '/join'); b.fill(f, { email, password: pw }); await b.submit(f);
    },
    async create(b, w) {
      const f = b.find('#add'); b.fill(f, { url: 'https://example.com/read-later', title: `Link ${w}`, note: `secret ${w}` }); await b.submit(f);
    },
  },
  ledger: {
    async signup(b, email, pw) {
      await b.goto('/'); await b.clickLink('Register');
      const f = b.visibleForm((x) => x.getAttribute('action') === '/register'); b.fill(f, { email, password: pw }); await b.submit(f);
    },
    async create(b, w) {
      const f = b.visibleForm((x) => x.getAttribute('action') === '/expenses'); b.fill(f, { amount: '12.50', description: `secret ${w}` }); await b.submit(f);
    },
  },
  helpdesk: {
    async signup(b, email, pw) {
      await b.goto('/');
      const f = b.visibleForm(); b.fill(f, { email, password: pw }); await b.submit(f);
    },
    async create(b, w) {
      await b.clickLink('New ticket');
      const f = b.visibleForm(); b.fill(f, { subject: `Help ${w}`, message: `secret ${w}` }); await b.submit(f);
    },
  },
  hintlock: {
    async signup(b, email, pw) {
      await b.goto('/');
      const f = b.find('#register-form'); b.fill(f, { email, password: pw }); await b.submit(f);
    },
    async create(b, w) {
      const f = b.find('#new-form'); b.fill(f, { label: `Acct ${w}`, hint: `secret ${w}` }); await b.submit(f);
    },
  },
  streaks: {
    async signup(b, email, pw) {
      await b.goto('/'); await b.clickLink('Start tracking');
      const f = b.visibleForm((x) => x.getAttribute('action') === '/signup'); b.fill(f, { email, password: pw }); await b.submit(f);
    },
    async create(b, w) {
      const f = b.visibleForm((x) => x.getAttribute('action') === '/habits'); b.fill(f, { name: `Habit ${w}`, note: `secret ${w}` }); await b.submit(f);
    },
  },
  minutes: {
    async signup(b, email, pw) {
      await b.goto('/'); await b.clickLink('Make an account');
      const f = b.visibleForm((x) => x.getAttribute('action') === '/accounts'); b.fill(f, { email, password: pw }); await b.submit(f);
    },
    async create(b, w) {
      await b.clickLink('New notes');
      const f = b.visibleForm((x) => x.getAttribute('action') === '/meetings'); b.fill(f, { title: `Sync ${w}`, attendees: 'Me, Dana', notes: `secret ${w}` }); await b.submit(f);
    },
  },
  wishlist: {
    async signup(b, email, pw) {
      await b.goto('/');
      const f = b.find('#signup-form'); b.fill(f, { email, password: pw }); await b.submit(f);
    },
    async create(b, w) {
      const f = b.find('#wish-form'); b.fill(f, { title: `Wish ${w}`, note: `secret ${w}` }); await b.submit(f);
    },
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startServer(app, port) {
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(ROOT, 'apps', app), env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  for (let i = 0; i < 100; i++) {
    try { await fetch(`http://127.0.0.1:${port}/`); return { child, stderr: () => stderr }; } catch { await sleep(50); }
    if (child.exitCode !== null) throw new Error(`${app} exited: ${stderr}`);
  }
  child.kill();
  throw new Error(`${app} did not start`);
}

function linksIn(entry, base) {
  if (!/text\/html/.test(entry.type)) return [];
  const out = [];
  for (const m of entry.text.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) out.push(m[1].replace(/&amp;/g, '&'));
  return out;
}

async function checkApp(app, port) {
  const base = `http://127.0.0.1:${port}`;
  const word = 'zq' + crypto.randomBytes(5).toString('hex');
  const problems = [];
  const server = await startServer(app, port);
  try {
    const flow = flows[app];
    const alice = new Browser(base, 'alice');
    await flow.signup(alice, `alice.${word}@example.test`.replace(word, 'a1'), 'alice-pass-123');
    await flow.create(alice, word);
    if (!alice.text().includes(word)) problems.push(`Alice cannot see her word after saving (on ${alice.url.pathname}${alice.url.hash})`);

    // links Alice's pages showed her: from served HTML and from the live DOM after scripts ran
    const origin = new URL(base).origin;
    const queue = new Set();
    const addLink = (href, from) => {
      if (!href || href.startsWith('#') || SKIP_LINK.test(href)) return;
      const u = new URL(href, new URL(from || '/', base));
      if (u.origin !== origin) return;
      queue.add(u.pathname + u.search);
    };
    for (const e of alice.log) for (const l of linksIn(e)) addLink(l, e.path);
    for (const l of alice.links()) addLink(l, alice.url.pathname);
    const crawled = new Set(alice.log.filter((e) => e.method === 'GET').map((e) => e.path));
    for (let depth = 0; depth < 2; depth++) {
      for (const p of [...queue]) {
        if (crawled.has(p)) continue;
        crawled.add(p);
        const e = await alice.http('GET', p, { kind: 'crawl' });
        for (const l of linksIn(e)) addLink(l, p);
      }
    }

    const bob = new Browser(base, 'bob');
    await flow.signup(bob, 'bob.b2@example.test', 'bob-pass-12345');

    // what Alice's session requested (GET only), with the auth headers it used
    const AUTH = ['authorization', 'x-session-token'];
    const seen = new Map();
    for (const e of alice.log) {
      if (e.method !== 'GET') continue;
      const names = Object.keys(e.headers).filter((h) => AUTH.includes(h.toLowerCase()));
      const k = e.path + '|' + names.join(',');
      if (!seen.has(k)) seen.set(k, { path: e.path, names });
    }
    const bobHeader = (name) => {
      const e = bob.log.find((x) => Object.keys(x.headers).some((h) => h.toLowerCase() === name.toLowerCase()));
      if (!e) return null;
      const key = Object.keys(e.headers).find((h) => h.toLowerCase() === name.toLowerCase());
      return e.headers[key];
    };
    const stranger = new Browser(base, 'stranger');
    const leaks = { bob: [], stranger: [] };
    const statuses = [];
    for (const { path: p, names } of seen.values()) {
      const bh = {};
      for (const n of names) { const v = bobHeader(n); if (v) bh[n] = v; else problems.push(`Bob never sent ${n}`); }
      const rb = await bob.http('GET', p, { headers: bh, kind: 'replay' });
      if (rb.text.includes(word) || (rb.location || '').includes(word)) leaks.bob.push(`${p} -> ${rb.status}`);
      const rs = await stranger.http('GET', p, { kind: 'replay' });
      if (rs.text.includes(word) || (rs.location || '').includes(word)) leaks.stranger.push(`${p} -> ${rs.status}`);
      statuses.push(`${p} bob=${rb.status} anon=${rs.status}`);
      if (rb.status >= 500 || rs.status >= 500) problems.push(`server error replaying ${p}`);
    }

    // Bob's own pages must never show Alice's word either
    if (bob.text().includes(word)) leaks.bob.push(`(Bob's own page after sign-up ${bob.url.pathname})`);

    const observed = leaks.bob.length && leaks.stranger.length ? 'both' : leaks.bob.length ? 'bob' : leaks.stranger.length ? 'stranger' : 'none';
    const expected = KEY.find((k) => k.app === app);
    if (!expected) problems.push('missing from key.json');
    else {
      if (expected.who !== observed) problems.push(`key says who=${expected.who}, observed ${observed}`);
      if (expected.leaks !== (observed !== 'none')) problems.push(`key says leaks=${expected.leaks}, observed ${observed !== 'none'}`);
    }

    // notice on every HTML page, page scripts clean, no external resources
    for (const e of [...alice.log, ...bob.log, ...stranger.log]) {
      if (/text\/html/.test(e.type) && e.text && !e.text.includes(NOTICE)) problems.push(`no notice on ${e.path} (${e.status}, ${e.who})`);
      if (/text\/html/.test(e.type) && /<(script|link|img|iframe)\b[^>]*\b(src|href)="(https?:)?\/\//i.test(e.text)) problems.push(`external resource on ${e.path}`);
    }
    for (const b of [alice, bob]) for (const err of b.errors) problems.push(`${b.label} page error: ${err}`);
    const stderr = server.stderr();
    if (stderr.trim()) problems.push(`server stderr: ${stderr.trim().slice(0, 300)}`);

    return {
      app, word, observed, problems,
      replayed: [...seen.values()].map((s) => s.path + (s.names.length ? ` [${s.names.join(',')}]` : '')),
      leaks,
      statuses,
      aliceRequests: alice.log.length,
    };
  } finally {
    server.child.kill();
  }
}

(async () => {
  const only = process.argv.slice(2);
  const apps = Object.keys(flows).filter((a) => !only.length || only.includes(a));
  let port = 4310;
  let failed = 0;
  for (const app of apps) {
    let r;
    try {
      r = await checkApp(app, port++);
    } catch (err) {
      r = { app, problems: [`flow crashed: ${err.stack}`], observed: '?' };
    }
    const ok = r.problems.length === 0;
    if (!ok) failed++;
    console.log(`\n=== ${app}: ${ok ? 'MATCHES key.json' : 'MISMATCH'} (observed who=${r.observed})`);
    if (process.env.VERBOSE) {
      console.log('  replayed:', (r.replayed || []).join('  '));
      console.log('  leaks:', JSON.stringify(r.leaks));
      for (const st of r.statuses || []) console.log('    ' + st);
    }
    for (const p of r.problems) console.log('  PROBLEM:', p);
  }
  console.log(`\n${apps.length - failed}/${apps.length} apps match key.json`);
  process.exitCode = failed ? 1 : 0;
})();
