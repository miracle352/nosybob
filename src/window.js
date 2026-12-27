// Runs on Alice's and Bob's Sprites as a service: keeps the browser open between moves. Only this computer can reach it.
import http from 'node:http';
import { Eyes } from './eyes.js';
import { trust } from './trust.js';
let note;
try {
  note = `${trust()} extra certificates added`;
} catch (e) {
  note = `could not add certificates: ${e.message.split('\n')[0]}`;
}
const eyes = new Eyes({ origin: process.env.APP });
let line = Promise.resolve();
http
  .createServer(async (q, r) => {
    let b = '';
    for await (const c of q) b += c;
    const job = line
      .then(async () => ({ ok: await eyes.do(JSON.parse(b)) }))
      .catch(e => ({ error: e.message.split('\n')[0] + (/CERT/.test(e.message) ? ` [${note}]` : '') }));
    line = job;
    r.end(JSON.stringify(await job));
  })
  .listen(process.env.NB_PORT ?? 7070, '127.0.0.1');
process.on('SIGTERM', async () => {
  await Promise.race([eyes.close(), new Promise(r => setTimeout(r, 3000))]).catch(() => {});
  process.exit(0);
});
