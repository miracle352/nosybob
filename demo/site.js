// The whole site on this computer, with a browser from here instead of Sprites: node demo/site.js
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { home } from '../src/home.js'; import { Runs } from '../src/runs.js'; import { explore } from '../src/explore.js'; import { Eyes } from '../src/eyes.js'; import { describe, FIXES } from '../src/memory.js'; import { diary } from './diary.js';
const { PORT = 8080, CHROME = '/usr/bin/google-chrome', LEAKY = '1' } = process.env, d = diary({ code: 'demo', leaky: LEAKY === '1' }); await new Promise(r => d.listen(0, '127.0.0.1', r)); const origin = `http://127.0.0.1:${d.address().port}`;
const start = async ({ origin, code, tell }) => { const eyes = new Eyes({ origin, chrome: CHROME }); try { await explore({ origin, code, send: c => eyes.do(c), tell }); } finally { await eyes.close(); } };
const after = async (r, tell) => { const k = new Set(); for (const x of r.results.filter(x => x.verdict === 'leaked')) { const e = describe(x), f = FIXES[x.check.startsWith('Someone') ? 1 : 0]; if (!k.has(f._id)) { k.add(f._id); tell({ type: 'fix', body: e.body, fix: f.fix, seen: 0 }); } } };
home({ runs: new Runs({ dir: mkdtempSync(join(tmpdir(), 'bob-')), start, after }), practice: { origin, code: 'demo' } }).listen(PORT, () => console.log(`http://127.0.0.1:${PORT}`));
