import { readFileSync } from 'node:fs'; import { randomBytes } from 'node:crypto';
import { Person } from './person.js';
const HANDS = '/home/sprite/.nosybob/hands.mjs';
const pair = () => { const tag = randomBytes(4).toString('hex'); return { alice: `nosybob-alice-${tag}`, bob: `nosybob-bob-${tag}` }; };
/* Alice gets a new Sprite that can reach the app and nothing else.
   Bob is forked from it before Alice does anything, so the two start out identical. Both are deleted at the end. */
async function twoSprites(fly, origin, config, prepare, fn) {
  const names = pair(), made = [];
  try {
    made.push(names.alice); await fly.create(names.alice, config);
    await prepare(names.alice);
    await fly.allowOnly(names.alice, new URL(origin).hostname);
    await fly.checkpoint(names.alice, 'before-anything');
    made.push(names.bob); await fly.fork(names.alice, 'before-anything', names.bob);
    return await fn(names);
  } finally {
    for (const n of made.reverse()) await fly.remove(n).catch(e => { if (e.status !== 404) console.error(`Could not delete ${n}. Remove it by hand. ${e.message}`); });
  }
}
const file = name => readFileSync(new URL(`./${name}`, import.meta.url));

export const withComputers = (fly, origin, fn) => twoSprites(fly, origin, undefined, s => fly.write(s, HANDS, file('hands.js')), names => {
  const hands = (sprite, jar) => async req => JSON.parse(await fly.exec(sprite, ['node', HANDS, JSON.stringify({ jar: `/home/sprite/.nosybob-${jar}.json`, ...req })]));
  return fn({ alice: new Person('Alice', origin, hands(names.alice, 'alice')), bob: new Person('Bob', origin, hands(names.bob, 'bob')), nobody: new Person('A stranger', origin, hands(names.bob, 'nobody')) });
});

// The same, with a real browser on each. The image already has Chromium in it.
const DIR = '/opt/nosybob', IMAGE = 'mcr.microsoft.com/playwright:v1.66.1-noble', LIB = 'playwright-core@1.66.1';
export const withBrowsers = (fly, origin, fn, say = () => {}) => twoSprites(fly, origin, { image_url: IMAGE, max_cpus: 2, max_ram_gb: 4, max_disk_gb: 20, idle_timeout_ms: 120_000 }, async s => {
  say('Alice has a computer');
  for (const f of ['eyes.js', 'window.js', 'ask.js']) await fly.write(s, `${DIR}/${f}`, file(f));
  await fly.write(s, `${DIR}/package.json`, '{"type":"module"}');
  await fly.exec(s, ['npm', 'install', '--prefix', DIR, '--no-audit', '--no-fund', LIB], 180_000);   // before the network is locked
  await fly.service(s, 'window', { argv: ['node', `${DIR}/window.js`], env: { APP: new URL(origin).origin, PLAYWRIGHT_BROWSERS_PATH: '/ms-playwright' } });
  say('Alice has a browser');
}, names => {
  say('Bob has the same one');
  // Alice moves on her Sprite. Bob and the stranger move on Bob's.
  return fn(async cmd => { const a = JSON.parse(await fly.exec(cmd.who === 'alice' ? names.alice : names.bob, ['node', `${DIR}/ask.js`, JSON.stringify(cmd)], 90_000)); if (a.error) throw new Error(a.error); return a.ok; });
});
