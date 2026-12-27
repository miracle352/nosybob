// The Sprite that never sleeps on the job: nosybob-home.
import { randomBytes } from 'node:crypto'; import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { Regulars } from './regulars.js'; import { GROUND } from '../demo/ground.js'; import { makeReporter } from './github.js'; import { owns } from './run.js'; import { home } from './home.js'; import { Runs } from './runs.js'; import { makeVoice } from './voice.js'; import { makeBrain } from './brain.js'; import { explore } from './explore.js'; import { Sprites } from './sprites.js'; import { makeMemory } from './memory.js'; import { makeFiler, makeTray } from './file.js'; import { withBrowsers, sweep } from './computers.js';
const { PORT = 8080, DATA = '/home/sprite/data', PRACTICE, CODE = 'demo', GATEWAY = 'http://sprite.internal/v1/gateway', REPO, SITE, GROUND_URL } = process.env;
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
  if (tray) { tray.put(r.id, notes); await tray.empty(); } };
const runs = new Runs({ dir: `${DATA}/runs`, start, after });
const tray = filer && makeTray({ file: `${DATA}/box.json`, filer, find: id => runs.all.get(id), filed: (r, f) => ['done', 'stopped'].includes(r.state) ? runs.late(r, { type: 'filed', ...f }) : runs.tell(r, { type: 'filed', ...f }) }); tray?.empty();
mkdirSync(DATA, { recursive: true }); if (!existsSync(`${DATA}/nightkey`)) writeFileSync(`${DATA}/nightkey`, randomBytes(24).toString('hex'), { mode: 0o600 });
const regulars = new Regulars({ file: `${DATA}/regulars.json`, runs, owns, report: links.github && REPO && makeReporter({ url: links.github, repo: REPO, site: SITE }) }); if (PRACTICE) regulars.add({ origin: PRACTICE, code: CODE, mine: true, name: 'Dear Diary', about: 'A diary that loads its notes with a script. Every note has a numbered address.' });
if (GROUND_URL) for (const [name, g] of Object.entries(GROUND)) regulars.add({ origin: GROUND_URL.replace('{name}', name), code: CODE, mine: true, name: name[0].toUpperCase() + name.slice(1), about: g.about });
home({ runs, regulars: fly && regulars, nightKey: readFileSync(`${DATA}/nightkey`, 'utf8').trim(), voice: links.deepgram && makeVoice({ dir: `${DATA}/voice`, url: links.deepgram }), practice: { origin: PRACTICE, code: CODE } }).listen(PORT, () => console.log(`home on ${PORT}. runs ${start ? 'on' : 'off'}. connectors: ${Object.keys(links).join(', ') || 'none'}`));
