import { readFileSync } from 'node:fs'; import { randomBytes } from 'node:crypto';
import { Person } from './person.js';
const HANDS = '/home/sprite/.nosybob/hands.mjs';
/* Alice gets a new Sprite that can reach the app and nothing else.
   Bob is forked from it before Alice does anything, so the two start out identical. Both are deleted at the end. */
export async function withComputers(fly, origin, fn) {
  const tag = randomBytes(4).toString('hex'), names = { alice: `nosybob-alice-${tag}`, bob: `nosybob-bob-${tag}` }, made = [];
  const hands = (sprite, jar) => async req => JSON.parse(await fly.exec(sprite, ['node', HANDS, JSON.stringify({ jar: `/home/sprite/.nosybob/${jar}.json`, ...req })]));
  try {
    made.push(names.alice); await fly.create(names.alice, ['nosybob']);
    await fly.write(names.alice, HANDS, readFileSync(new URL('./hands.js', import.meta.url)));
    await fly.allowOnly(names.alice, new URL(origin).hostname);
    await fly.checkpoint(names.alice, 'before-anything');
    made.push(names.bob); await fly.fork(names.alice, 'before-anything', names.bob);
    return await fn({ alice: new Person('Alice', origin, hands(names.alice, 'alice')), bob: new Person('Bob', origin, hands(names.bob, 'bob')), nobody: new Person('Nobody', origin, hands(names.bob, 'nobody')) });
  } finally {
    for (const n of made.reverse()) await fly.remove(n).catch(e => { if (e.status !== 404) console.error(`Could not delete ${n}. Remove it by hand. ${e.message}`); });
  }
}
