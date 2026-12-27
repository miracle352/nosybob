// What Fly's schedule runs. Asks the site to do the round and waits, so the Sprite stays awake until Bob is done.
import { readFileSync } from 'node:fs';
const { PORT = 8080, DATA = '/home/sprite/data' } = process.env;
const h = { 'x-night': readFileSync(`${DATA}/nightkey`, 'utf8').trim() },
  u = `http://127.0.0.1:${PORT}/api/nightly`,
  ask = async m => {
    const r = await fetch(u, { method: m, headers: h });
    if (!r.ok) throw new Error(`the site answered ${r.status}`);
    return r.json();
  };
let s,
  up = 0;
for (;;)
  try {
    s = await ask('POST');
    break;
  } catch (e) {
    if (++up > 30) throw e;
    await new Promise(r => setTimeout(r, 1000));
  } // it may still be waking
while (s.busy) {
  await new Promise(r => setTimeout(r, 3000));
  s = await ask('GET');
}
console.log(JSON.stringify(s.last, null, 1));
