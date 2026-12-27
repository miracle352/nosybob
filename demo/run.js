import { diary, map } from './diary.js';
import { run } from '../src/run.js';
for (const leaky of [true, false]) {
  const s = diary({ leaky, code: 'demo' });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const out = await run({ origin: `http://127.0.0.1:${s.address().port}`, code: 'demo', map });
  console.log(`\n${leaky ? 'LEAKY' : 'FIXED'} diary`);
  for (const r of out.results) console.log(`  ${r.verdict.padEnd(10)} ${r.check}  (${r.why})`);
  s.close();
}
