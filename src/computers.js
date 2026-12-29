import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { Person } from './person.js';
import { safeOrigin } from './safe.js';
const HANDS = '/home/sprite/.nosybob/hands.mjs';
const pair = () => {
  const tag = randomBytes(4).toString('hex');
  return { alice: `nb-alice-${tag}`, bob: `nb-bob-${tag}` };
};
/* Alice gets a new Sprite that can reach the app and nothing else.
   Bob is forked from it before Alice does anything, so the two start out identical. Both are deleted at the end. */
// Fly takes a moment to really delete a Sprite. On a small plan the last run's pair can still count, so wait for room instead of failing.
const pause = fly => fly.pause ?? 5000,
  sleep = ms => new Promise(r => setTimeout(r, ms));
async function room(fly, ask) {
  for (let i = 0; ; i++) {
    try {
      return await ask();
    } catch (e) {
      if (e.status !== 402 || i >= 24) throw e;
      await sleep(pause(fly));
    }
  }
}
async function gone(fly, list) {
  for (let i = 0; i < 24; i++) {
    const left = await fly.names('nb-').catch(() => []);
    if (!list.some(n => left.includes(n))) return;
    await sleep(pause(fly));
  }
}
async function twoSprites(fly, origin, prepare, fn, say = () => {}) {
  const names = pair(),
    made = [];
  try {
    await room(fly, () => fly.create(names.alice));
    made.push(names.alice);
    const got = await prepare(names.alice),
      also = Array.isArray(got) ? got.filter(h => typeof h === 'string') : []; // only the browser setup looks for other hosts
    await fly.allowOnly(names.alice, [new URL(origin).hostname, ...also]);
    say('Her internet is locked');
    await fly.checkpoint(names.alice, 'before-anything');
    say('Saved a checkpoint');
    await room(fly, () => fly.fork(names.alice, 'before-anything', names.bob));
    made.push(names.bob);
    return await fn(names);
  } finally {
    for (const n of made.reverse())
      await fly.remove(n).catch(e => {
        if (e.status !== 404) console.error(`Could not delete ${n}. Remove it by hand. ${e.message}`);
      });
    await gone(fly, made); // so the next run finds room
  }
}
const file = name => readFileSync(new URL(`./${name}`, import.meta.url));

export const withComputers = (fly, origin, fn) =>
  twoSprites(
    fly,
    origin,
    async s => {
      await fly.write(s, HANDS, file('hands.js'));
    },
    names => {
      const hands = (sprite, jar) => async req =>
        JSON.parse(await fly.exec(sprite, ['node', HANDS, JSON.stringify({ jar: `/home/sprite/.nosybob-${jar}.json`, ...req })]));
      return fn({
        alice: new Person('Alice', origin, hands(names.alice, 'alice')),
        bob: new Person('Bob', origin, hands(names.bob, 'bob')),
        nobody: new Person('A stranger', origin, hands(names.bob, 'nobody')),
      });
    },
  );

// The same, with a real browser on each. Alice installs it before her network is locked; Bob gets it by being forked from her.
const DIR = '/home/sprite/nosybob-kit',
  LIB = 'playwright-core@1.66.1',
  env = { PLAYWRIGHT_BROWSERS_PATH: `${DIR}/browsers` };
export const withBrowsers = (fly, origin, fn, say = () => {}) =>
  twoSprites(
    fly,
    origin,
    async s => {
      say('Alice has a computer');
      await fly.exec(s, ['mkdir', '-p', DIR]); // made by the sprite user, so npm can write there
      for (const f of ['eyes.js', 'window.js', 'ask.js', 'trust.js', 'stack.js', 'hosts.js'])
        await fly.write(s, `${DIR}/${f}`, file(f));
      // Uploaded files belong to root and npm must be able to rewrite this one, so the sprite user makes it.
      await fly.exec(s, ['sh', '-c', `echo '{"type":"module"}' > ${DIR}/package.json`]);
      await fly.exec(s, ['npm', 'install', '--prefix', DIR, '--no-audit', '--no-fund', '--no-update-notifier', LIB], {
        timeout_ms: 180_000,
      });
      say('Installing a browser');
      await fly.exec(
        s,
        ['node', `${DIR}/node_modules/playwright-core/cli.js`, 'install', '--with-deps', '--only-shell', 'chromium'],
        { timeout_ms: 280_000, env },
      );
      await fly.exec(s, ['sudo', 'apt-get', 'install', '-y', '-q', 'libnss3-tools'], { timeout_ms: 120_000 }); // certutil, for trust.js
      // While she can still reach anything: the hosts your app's own page uses, like its database or sign-in service.
      // Each has to be a real public address, the same test your app's own address passed.
      const also = [];
      try {
        const seen = JSON.parse(
          await fly.exec(s, ['node', `${DIR}/hosts.js`], { timeout_ms: 60_000, env: { ...env, APP: new URL(origin).origin } }),
        );
        for (const h of Array.isArray(seen) ? seen : [])
          if (typeof h === 'string' && also.length < 12)
            try {
              await safeOrigin(h);
              also.push(h);
            } catch {}
      } catch {}
      const node = (await fly.exec(s, ['node', '-p', 'process.execPath'])).trim(); // services don't get the usual PATH
      await fly.service(s, 'window', { argv: [node, `${DIR}/window.js`], env: { APP: new URL(origin).origin, ...env } });
      say('Alice has a browser');
      return also;
    },
    names => {
      say('Bob has the same one');
      // Alice moves on her Sprite. Bob and the stranger move on Bob's.
      return fn(async cmd => {
        const a = JSON.parse(
          await fly.exec(cmd.who === 'alice' ? names.alice : names.bob, ['node', `${DIR}/ask.js`, JSON.stringify(cmd)], {
            timeout_ms: 90_000,
          }),
        );
        if (a.error) throw new Error(a.error);
        return a.ok;
      });
    },
    say,
  );

// Anything a crash left behind. The token can only see names starting with nb-, so it can't reach the Sprite it lives on.
export async function sweep(fly) {
  for (const n of await fly.names('nb-')) if (/^nb-(alice|bob)-[0-9a-f]{8}$/.test(n)) await fly.remove(n).catch(() => {});
}
