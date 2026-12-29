// Bob against apps he has never seen, written by an agent that never saw his code.
// node blind/run.js   (set CHROME to where your Chrome is)
//
// Each app runs untouched. A small door in front of it adds the one thing Bob insists on, the owner's file at
// /.well-known/nosybob.txt, and passes everything else straight through. The answer key is only opened after
// every visit is over, so nothing Bob does can depend on it.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { explore } from '../src/explore.js';
import { Eyes } from '../src/eyes.js';
import { verdict } from '../src/runs.js';

const here = new URL('.', import.meta.url).pathname,
  CHROME = process.env.CHROME ?? '/usr/bin/google-chrome',
  CODE = 'blind-benchmark',
  only = process.argv[2],
  apps = readdirSync(here + 'apps')
    .filter(d => existsSync(`${here}apps/${d}/server.js`) && (!only || d === only))
    .sort();

const wait = ms => new Promise(r => setTimeout(r, ms));
async function up(port) {
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(500) });
      return;
    } catch {
      await wait(100);
    }
  }
  throw new Error(`nothing answered on ${port}`);
}
// The owner's file, and nothing else changed.
const door = to =>
  http.createServer((q, r) => {
    if (q.url === '/.well-known/nosybob.txt') return r.writeHead(200, { 'content-type': 'text/plain' }).end(CODE);
    const p = http.request({ host: '127.0.0.1', port: to, method: q.method, path: q.url, headers: q.headers }, a => {
      r.writeHead(a.statusCode, a.rawHeaders);
      a.pipe(r);
    });
    p.on('error', e => r.writeHead(502).end(e.message));
    q.pipe(p);
  });

const seen = [];
for (const [i, name] of apps.entries()) {
  const port = 9400 + i * 2,
    app = spawn(process.execPath, ['server.js'], {
      cwd: `${here}apps/${name}`,
      env: { ...process.env, PORT: port },
      stdio: 'ignore',
    }),
    front = door(port);
  await new Promise(r => front.listen(port + 1, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${port + 1}`,
    eyes = new Eyes({ origin, chrome: CHROME });
  const t = Date.now();
  let r;
  try {
    await up(port);
    // No brain: the AI is switched off, so every step is plain rules. On Fly he can ask a model when they run out.
    r = await explore({ origin, code: CODE, send: c => eyes.do(c) });
  } catch (e) {
    r = { results: [{ check: 'The visit', verdict: 'unfinished', why: e.message.split('\n')[0] }] };
  } finally {
    await Promise.resolve(eyes.close()).catch(() => {});
    front.close();
    app.kill();
  }
  const got = r.results.filter(x => x.verdict === 'leaked'),
    who = [...new Set(got.map(x => (x.check.startsWith('Someone') ? 'stranger' : 'bob')))].sort(),
    stuck = r.results.filter(x => x.verdict === 'unfinished').map(x => `${x.check}: ${x.why}`);
  seen.push({
    app: name,
    said: verdict(r.results),
    who,
    checks: r.results.length,
    stuck,
    secs: Math.round((Date.now() - t) / 1000),
  });
  console.log(
    `${name}: ${verdict(r.results)}${who.length ? ` (as ${who.join(' and ')})` : ''}, ${r.results.length} checks, ${seen.at(-1).secs}s`,
  );
}

// Only now, the answers.
const key = JSON.parse(readFileSync(here + 'key.json', 'utf8')),
  truth = Object.fromEntries(key.map(k => [k.app, k])),
  as = w => (w === 'both' ? ['bob', 'stranger'] : w === 'none' ? [] : [w]),
  rows = seen.map(s => {
    const k = truth[s.app],
      outcome = !k
        ? 'not in the key'
        : s.said === 'unfinished'
          ? 'stuck'
          : k.leaks && s.said === 'leaked'
            ? 'caught'
            : k.leaks
              ? 'missed'
              : s.said === 'leaked'
                ? 'false alarm'
                : 'right, kept out';
    return { ...s, k, outcome, exact: k && s.said === 'leaked' && as(k.who).join() === s.who.join() };
  }),
  count = o => rows.filter(r => r.outcome === o).length,
  leaky = rows.filter(r => r.k?.leaks).length;
const tally = {
  apps: rows.length,
  leaky,
  caught: count('caught'),
  missed: count('missed'),
  falseAlarms: count('false alarm'),
  rightlyKeptOut: count('right, kept out'),
  stuck: count('stuck'),
};
const md = [
  '# Blind test results',
  '',
  `Run on ${new Date().toISOString().slice(0, 10)} with the AI switched off. ${tally.apps} apps, ${tally.leaky} of them leaky according to the key.`,
  '',
  `- Caught: **${tally.caught} of ${tally.leaky}** leaky apps`,
  `- Called a leak where there wasn't one: **${tally.falseAlarms}**`,
  `- Rightly couldn't get in: ${tally.rightlyKeptOut} of ${tally.apps - tally.leaky} safe apps`,
  `- Missed: ${tally.missed}`,
  `- Got stuck (never counted as a pass): ${tally.stuck}`,
  '',
  '| App | The key says | Bob said | Who got in | Outcome |',
  '|---|---|---|---|---|',
  ...rows.map(
    r =>
      `| ${r.app} | ${r.k ? (r.k.leaks ? `leaks to ${r.k.who}` : 'safe') : '?'} | ${r.said} | ${r.who.join(' and ') || 'nobody'} | ${r.outcome}${r.exact === false && r.outcome === 'caught' ? ' (not everyone the key lists)' : ''} |`,
  ),
  '',
  ...rows
    .filter(r => r.stuck.length && r.outcome !== 'caught')
    .flatMap(r => [`**${r.app}**, where he got stuck:`, '', ...r.stuck.slice(0, 3).map(s => `- ${s}`), '']),
  '## What the key says about each app',
  '',
  ...key.map(k => `- **${k.app}**: ${k.how}`),
  '',
].join('\n');
writeFileSync(here + 'last-run.md', md);
writeFileSync(here + 'last-run.json', JSON.stringify({ tally, rows }, null, 2) + '\n');
console.log('\n' + JSON.stringify(tally));
