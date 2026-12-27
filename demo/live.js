// SPRITES_TOKEN=... APP=https://... CODE=... node demo/live.js      add --told to use the described diary and no browser
import { map } from './diary.js';
import { run } from '../src/run.js';
import { explore } from '../src/explore.js';
import { makeBrain } from '../src/brain.js';
import { Sprites } from '../src/sprites.js';
import { withComputers, withBrowsers } from '../src/computers.js';
const { SPRITES_TOKEN: token, APP: origin, CODE: code, BRAIN: url } = process.env,
  told = process.argv.includes('--told'),
  t = Date.now(),
  say = m => console.log(`  ${((Date.now() - t) / 1000).toFixed(0).padStart(3)}s  ${m}`);
try {
  const fly = new Sprites({ token }),
    out = told
      ? await withComputers(fly, origin, people => run({ origin, code, map, people }))
      : await withBrowsers(fly, origin, send => explore({ origin, code, send, brain: url && makeBrain({ url }) }), say);
  if (out.steps) say(`Alice did: ${out.steps.alice.join(', ')}. AI asked ${out.asked} times.`);
  for (const r of out.results) console.log(`  ${r.verdict.padEnd(10)} ${r.check}  (${r.why})`);
  say('done');
} catch (e) {
  say(`Stopped: ${e.message}`);
  process.exitCode = 1;
}
