// The Sprite that never sleeps on the job: nosybob-home.
import { readFileSync } from 'node:fs'; import { home } from './home.js'; import { Runs } from './runs.js'; import { makeVoice } from './voice.js'; import { makeBrain } from './brain.js'; import { explore } from './explore.js'; import { Sprites } from './sprites.js'; import { makeMemory } from './memory.js'; import { makeFiler } from './file.js'; import { withBrowsers, sweep } from './computers.js';
const { PORT = 8080, DATA = '/home/sprite/data', PRACTICE, CODE = 'demo', GATEWAY = 'http://sprite.internal/v1/gateway' } = process.env;
let token = ''; try { token = readFileSync(`${DATA}/token`, 'utf8').replace(/[^\x21-\x7e]/g, ''); } catch {}
const links = await fetch(GATEWAY + '/list', { signal: AbortSignal.timeout(10_000) }).then(r => r.json()).then(l => Object.fromEntries(l.connections.map(c => [c.provider, `${GATEWAY}/${c.provider}/${c.id}`]))).catch(e => (console.error('no connectors:', e.message), {}));
const fly = token && new Sprites({ token }); if (fly) await sweep(fly).catch(e => console.error('sweep:', e.message));
const brain = links.custom_api && makeBrain({ url: links.custom_api }), say = { 'Alice has a computer': 'computer', 'Installing a browser': 'installing', 'Alice has a browser': 'browser', 'Bob has the same one': 'forked' };
const start = fly && (({ origin, code, tell }) => withBrowsers(fly, origin, send => explore({ origin, code, send, brain, tell }), m => tell({ type: 'stage', name: say[m] ?? m })));
const memory = links.pinecone && makeMemory({ url: links.pinecone }), filer = links.box && makeFiler({ url: links.box });
memory?.open().catch(e => console.error(e.message));
// Extras after a run. If one of them is down the run still counts, and we say nothing we didn't do.
const after = async (r, tell) => { let notes = [];
  if (memory) try { notes = await memory.recall(r.results, r.id); for (const n of notes) tell({ type: 'fix', ...n }); } catch (e) { console.error(e.message); }
  if (filer) try { tell({ type: 'filed', ...await filer(r, notes) }); } catch (e) { console.error(e.message); } };
home({ runs: new Runs({ dir: `${DATA}/runs`, start, after }), voice: links.deepgram && makeVoice({ dir: `${DATA}/voice`, url: links.deepgram }), practice: { origin: PRACTICE, code: CODE } }).listen(PORT, () => console.log(`home on ${PORT}. runs ${start ? 'on' : 'off'}. connectors: ${Object.keys(links).join(', ') || 'none'}`));
