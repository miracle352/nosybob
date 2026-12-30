// Puts your own Bob on your own Sprite, from your own computer.
//
//   node up.js --org my-org --owner "Ada"     the first time. Your answers are kept in bob.json
//   node up.js                                after that
//   node up.js quick                          sends new code up without sending him round. About a minute
//   node up.js desk                           opens your private desk
//   node up.js fixed / leaky                  closes or opens the hole in the practice diary, then sends him round
//
// Needs Node 22 and the fly command, signed in. It makes one small token that can only touch Sprites named nb-..., and never prints it.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { platform, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)),
  notes = join(here, 'bob.json'),
  args = process.argv.slice(2),
  flag = n => {
    const i = args.indexOf(`--${n}`);
    return i < 0 ? undefined : args[i + 1];
  };
const kept = existsSync(notes) ? JSON.parse(readFileSync(notes, 'utf8')) : {},
  given = Object.fromEntries(['org', 'name', 'owner', 'repo', 'site'].map(k => [k, flag(k)]).filter(([, v]) => v)),
  me = { name: 'nosybob-home', owner: '', repo: '', ...kept, ...given };
const command = args.find(a => ['desk', 'fixed', 'leaky', 'quick'].includes(a));
if (!me.org) {
  console.log(
    'Which Fly organization should Bob live in? Run "fly orgs list" to see yours, then:\n\n  node up.js --org your-org --owner "Your name"\n',
  );
  process.exit(1);
}
if (Object.keys(given).length) writeFileSync(notes, JSON.stringify(me, null, 1));

const { FLY = 'fly', TOKEN_LIFE = '480h' } = process.env,
  ORG = me.org,
  S = me.name,
  H = '/home/sprite',
  NODE = '/usr/local/share/mise/installs/node/26.10.0/bin/node';
const tmp = mkdtempSync(join(tmpdir(), 'bob-')),
  wait = ms => new Promise(r => setTimeout(r, ms));
const service = n => process.env[`AT_${n.toUpperCase()}`] ?? `https://${n}--${S}--default--${ORG}.sprites.app`,
  PRACTICE = { diary: 8081, pinboard: 8082, vault: 8083, helpdesk: 8084 };

const go = (cmd, a) => {
  // A Mac's tar slips hidden ._ files into the archive unless it's told not to.
  const env = { ...process.env, COPYFILE_DISABLE: '1' },
    r = spawnSync(cmd, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env });
  if (r.error || r.status)
    throw new Error(
      (r.error?.message ?? r.stderr ?? '').trim().split('\n').slice(-4).join('\n') || `${cmd} stopped with ${r.status}`,
    );
  return r.stdout.trim();
};
const fly = (...a) => go(FLY, ['sprites', ...a]),
  inside = sh => fly('exec', '-o', ORG, '-s', S, '--no-stdin', '--', 'sh', '-c', sh),
  push = (f, to) => fly('file', 'push', '-o', ORG, '-s', S, f, to);
const step = async (t, f) => {
  process.stdout.write(t + ' ... ');
  try {
    const r = await f();
    console.log('ok');
    return r;
  } catch (e) {
    console.log('FAILED\n' + e.message);
    rmSync(tmp, { recursive: true, force: true });
    process.exit(1);
  }
};
const until = async (f, tries = 20) => {
  let e;
  for (let i = 0; i < tries; i++) {
    try {
      return await f();
    } catch (x) {
      e = x;
      await wait(1500);
    }
  }
  throw e;
};
const get = async (u, ok) => {
  const r = await fetch(u, { signal: AbortSignal.timeout(10_000) }),
    t = await r.text();
  if (!r.ok || !ok(t)) throw new Error(`${u} answered ${r.status}: ${t.slice(0, 120)}`);
  return t;
};
const logs = re => {
  try {
    return fly('services', 'logs', '-o', ORG, S, 'http', '--no-tail')
      .split('\n')
      .filter(l => re.test(l))
      .slice(-3)
      .join('\n');
  } catch (e) {
    return e.message;
  }
};

/** His address. Fly makes it up when the Sprite is born, so ask once and remember. */
const address = () => {
  if (me.site) return me.site;
  const url = /https:\/\/[\w.-]+\.sprites\.(app|dev)/.exec(fly('url', '-o', ORG, '-s', S))?.[0];
  if (!url) throw new Error(`Couldn't read the address of ${S}. Find it on your Fly dashboard and add --site https://...`);
  me.site = url;
  writeFileSync(notes, JSON.stringify(me, null, 1));
  return url;
};
const register = (name, port, script, env) => {
  fly(
    'services',
    'register',
    '-o',
    ORG,
    S,
    name,
    '--port',
    String(port),
    '--protocol',
    'http',
    ...Object.entries({ PORT: port, ...env }).flatMap(([k, v]) => ['--env', `${k}=${v}`]),
    '--restart',
    'always',
    '--',
    NODE,
    `${H}/nosybob/${script}`,
  );
  fly('services', 'restart', '-o', ORG, S, name);
};
const diary = leaky => register('diary', PRACTICE.diary, 'demo/serve.js', { CODE: 'demo', LEAKY: leaky ? 1 : 0 });
const hello = n =>
  step(`Checking ${n}`, () => until(() => get(service(n) + '/.well-known/nosybob.txt', t => t.trim() === 'demo')));

function openDesk(site) {
  const ticket = /[\w-]{32}\s*$/.exec(inside(`${NODE} ${H}/nosybob/src/ticket.js`))?.[0].trim();
  if (!ticket) throw new Error('No ticket came back');
  const link = `${site}/desk#t=${ticket}`,
    [cmd, a] = { win32: ['rundll32', ['url.dll,FileProtocolHandler', link]], darwin: ['open', [link]] }[platform()] ?? [
      'xdg-open',
      [link],
    ],
    r = spawnSync(process.env.OPEN ?? cmd, process.env.OPEN ? [link] : a, { stdio: 'ignore' });
  // The link is a key until it's used, so only show it when it couldn't be opened.
  console.log(
    r.error || r.status
      ? `\nOpen this within ten minutes. It works once, so don't share it:\n${link}`
      : '\nYour desk is open in your browser. That browser stays signed in for 60 days.',
  );
}

const book = async site => {
    const r = await fetch(site + '/api/ground');
    return r.ok ? r.json() : [];
  },
  count = b => b.reduce((n, a) => n + a.nights.length, 0);
async function rounds(site) {
  const before = await book(site),
    want = count(before) + Math.max(before.length, 1),
    t = Date.now();
  await step('Ringing the nightly alarm now', () => fly('automations', 'run', '-o', ORG, S, 'bobs-round'));
  process.stdout.write('Bob is out visiting his practice apps. This takes about six minutes ');
  for (;;) {
    await wait(5000);
    process.stdout.write('.');
    const b = await book(site).catch(() => null);
    if (b && count(b) >= want) {
      console.log('\n');
      return b;
    }
    if (Date.now() - t > 900_000) {
      console.log(
        '\nHe has not come back after 15 minutes. What Fly says:\n' + fly('automations', 'get', '-o', ORG, S, 'bobs-round'),
      );
      process.exit(1);
    }
  }
}
function tell(b) {
  for (const a of b) {
    const n = a.nights[0];
    console.log(
      `${(a.name ?? '').padEnd(11)} ${n.verdict.padEnd(10)} (${n.news})  asked the AI ${n.asked ?? 0}x, remembered ${n.recalled ?? 0}x${a.issue ? '  ' + a.issue : ''}${n.why ? `\n${''.padEnd(12)}why: ${n.why}` : ''}`,
    );
  }
  if (me.repo && b.some(a => a.nights[0].verdict === 'leaked' && !a.issue))
    console.log('No GitHub issue for a leak: ' + (logs(/github/i) || 'is GitHub connected?'));
}

if (command === 'desk') {
  try {
    openDesk(address());
  } catch (e) {
    console.log(e.message);
    process.exitCode = 1;
  }
  rmSync(tmp, { recursive: true, force: true });
  process.exit();
}
if (command === 'fixed' || command === 'leaky') {
  const site = address();
  await step(`Making the diary ${command}`, () => diary(command === 'leaky'));
  await hello('diary');
  rmSync(tmp, { recursive: true, force: true });
  tell(await rounds(site));
  process.exit(0);
}

if (!me.site)
  await step('Finding his Sprite, or making one', () => {
    try {
      fly('info', '-o', ORG, '-s', S);
    } catch {
      fly('create', '-o', ORG, S, '--skip-console');
      fly('config', 'update', '-o', ORG, '-s', S, '--url-auth', 'public');
    }
  });
const site = await step('Reading his address', address);
await step('Packing the code', () =>
  go('tar', [
    'czf',
    join(tmp, 'code.tgz'),
    '--exclude',
    'node_modules',
    '--exclude',
    '.git',
    '--exclude',
    'bob.json',
    '-C',
    dirname(here),
    basename(here),
  ]),
);
await step('Sending it up', () => {
  inside(`mkdir -p ${H}/data ${H}/nosybob`);
  push(join(tmp, 'code.tgz'), `${H}/data/code.tgz`);
  inside(
    `cd ${H}/nosybob && rm -rf site src demo && tar xzf ${H}/data/code.tgz --strip-components=1 -C ${H}/nosybob && rm -f ${H}/data/code.tgz`,
  );
});
const quick = command === 'quick';
if (!quick)
  await step('Making a token that can only touch Alice and Bob', () => {
    const t = go(FLY, [
      'tokens',
      'create',
      'sprites',
      '--org',
      ORG,
      '--name',
      'nosybob-site',
      '--expiry',
      TOKEN_LIFE,
      '--name-prefix',
      'nb-',
    ]);
    if (!t) throw new Error('Fly gave back an empty token');
    writeFileSync(join(tmp, 'token'), t, { mode: 0o600 });
    push(join(tmp, 'token'), `${H}/data/token.new`);
    inside(`umask 077; cat ${H}/data/token.new > ${H}/data/token && chmod 600 ${H}/data/token && rm -f ${H}/data/token.new`);
    rmSync(join(tmp, 'token'));
  });
await step('Starting the practice apps', () => {
  diary(true);
  for (const n of ['pinboard', 'vault', 'helpdesk']) register(n, PRACTICE[n], 'demo/ground-serve.js', { APP: n, CODE: 'demo' });
  fly('config', 'update', '-o', ORG, S, ...Object.keys(PRACTICE).flatMap(n => ['--public-service', n]));
});
await step('Waking Bob', () =>
  register('http', 8080, 'src/main.js', {
    PRACTICE: service('diary'),
    CODE: 'demo',
    SITE: site,
    REPO: me.repo,
    OWNER: me.owner,
    GROUND_URL: service('{name}'),
  }),
);
for (const n of Object.keys(PRACTICE)) await hello(n);
await step('Checking the front page', () => until(() => get(site + '/', t => t.includes('Nosy Bob'))));
await step('Checking his desk', () => until(() => get(site + '/api/desk', t => t.includes('"guest"'))));
rmSync(tmp, { recursive: true, force: true });
if (!quick)
  await step('Setting his alarm for 2:10 every night', () => {
    const how = [
      '-o',
      ORG,
      S,
      'bobs-round',
      '--cron',
      '10 2 * * *',
      '--exec',
      '--timeout',
      '60m',
      '--after',
      'sleep_if_woken',
      '--',
      NODE,
      `${H}/nosybob/src/nightly.js`,
    ];
    try {
      fly('automations', 'create', ...how);
    } catch {
      fly('automations', 'update', ...how);
    }
  });

if (quick) {
  // He rewrites a plain note when he wakes up, which takes a few seconds.
  const note = await step('Waiting for his note', async () => {
    for (let i = 0; ; i++) {
      const d = await fetch(site + '/api/desk')
        .then(r => r.json())
        .catch(() => ({}));
      if (d.note?.by === 'bob' || i > 12) return d.note;
      await wait(4000);
    }
  });
  const ears = await (async () => inside(`${NODE} ${H}/nosybob/src/earcheck.js`))().catch(e => e.message);
  console.log(
    `\nDeepgram: ${ears.trim().split('\n').at(-1)}\n\nHis note, ${note?.by === 'bob' ? 'in his own words' : 'the plain one'}:\n${note?.text ?? '(none)'}${note?.by === 'bob' ? '' : '\n\n' + logs(/note:/)}\n\nFront page  ${site}\nYour desk   node up.js desk`,
  );
  process.exit(0);
}
tell(await rounds(site));
const r = await fetch(site + '/api/best')
    .then(r => r.json())
    .catch(() => ({})),
  ev = r.events ?? [],
  d = await fetch(site + '/api/desk')
    .then(r => r.json())
    .catch(() => ({})),
  v = await fetch(`${site}/api/runs/${r.id}/voice`).catch(() => ({})),
  s = await fetch(site + '/api/desk/search?q=how+to+find+the+way+in')
    .then(r => r.json())
    .catch(() => ({}));
const post = await (async () => inside(`${NODE} ${H}/nosybob/src/mailcheck.js`))().catch(e => e.message),
  ears = await (async () => inside(`${NODE} ${H}/nosybob/src/earcheck.js`))().catch(e => e.message);
console.log(
  `\nPictures: ${ev.filter(e => e.type === 'shot').length}\nPinecone: ${s.hits?.length ? `ok, ${s.hits.length} memories found${s.hits.some(h => h.words) ? ', by word and by meaning' : ', by meaning only'}` : `nothing came back. ${logs(/pinecone|memory/i)}`}\nBox: ${ev.some(e => e.type === 'filed') ? 'ok' : 'still waiting. ' + logs(/box/i)}\nDeepgram: ${ears.trim().split('\n').at(-1)}${v.ok ? '' : '. His fixed lines came back empty'}\nAgentMail: ${post.trim().split('\n').at(-1)}\nHis note: ${d.note?.by === 'bob' ? 'in his own words' : 'the plain one. ' + logs(/note:/)}\n\nFront page  ${site}\nYour desk   node up.js desk`,
);
