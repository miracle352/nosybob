// SPRITES_TOKEN=... APP=https://... CODE=... node demo/live.js   (the app must be a running Dear Diary)
import { map } from './diary.js'; import { run } from '../src/run.js'; import { Sprites } from '../src/sprites.js'; import { withComputers } from '../src/computers.js';
const { SPRITES_TOKEN: token, APP: origin, CODE: code } = process.env;
console.log('Setting up two computers. This can take a minute.');
const t = Date.now(), out = await withComputers(new Sprites({ token }), origin, people => run({ origin, code, map, people }));
for (const r of out.results) console.log(`  ${r.verdict.padEnd(10)} ${r.check}  (${r.why})`); console.log(`  ${((Date.now() - t) / 1000).toFixed(0)}s`);
