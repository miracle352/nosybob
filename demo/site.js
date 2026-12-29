// The whole site on this computer, with a browser from here instead of Sprites, and stand-ins for Pinecone and the AI: node demo/site.js
import * as io from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Bob, Owner } from '../src/bob.js';
import { makeDesk } from '../src/desk.js';
import { explore } from '../src/explore.js';
import { Eyes } from '../src/eyes.js';
import { home } from '../src/home.js';
import { makeKeys, makeTicket } from '../src/keys.js';
import { makeLessons } from '../src/lessons.js';
import { makeMemory } from '../src/memory.js';
import { makeModel } from '../src/model.js';
import { Notes } from '../src/note.js';
import { Regulars } from '../src/regulars.js';
import { owns } from '../src/run.js';
import { Runs } from '../src/runs.js';
import { diary } from './diary.js';
import { GROUND } from './ground.js';
import { readFileSync } from 'node:fs';
import { makeEars, makeVoice } from '../src/voice.js';
import { guide, pretendDeepgram, pretendModel, pretendPinecone } from './pretend.js';

const { PORT = 8080, CHROME = '/usr/bin/google-chrome', NIGHT_KEY, DATA = io.mkdtempSync(join(tmpdir(), 'bob-')) } = process.env;
let port = +PORT;
const listen = s => new Promise(r => s.listen(++port, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`))); // the same ports every time, so his notebook still fits
const memory = makeMemory({ url: (await pretendPinecone()).url, wait: 1 });
// This stand-in looks one app up and reads the answer out. The real model does the talking on Fly.
const llm = await pretendModel(async m => {
  const last = m.at(-1).content;
  await new Promise(r => setTimeout(r, 700));
  if (!last.includes('tool_result')) return JSON.stringify({ use: 'search', q: last });
  const hit = JSON.parse(last).tool_result?.[0]?.text;
  return JSON.stringify({ say: hit ? `This is what I have on that. ${hit}` : "I don't have anything on that yet." });
});
const model = makeModel({ url: llm.url });
// Deepgram stand-in: whatever you say, it hears "Go to Helpdesk now", and it answers with a short tone.
const dg = await pretendDeepgram({
  hears: () => process.env.HEARS ?? 'Go to Helpdesk now.',
  sound: readFileSync(new URL('./sound/answer.mp3', import.meta.url)),
});
const voice = makeVoice({ dir: join(DATA, 'voice'), url: dg.url }),
  ears = makeEars({ url: dg.url });

// On Fly a visit starts by setting up two Sprites. Here there are none, so it plays those steps quickly to look the same.
const SETUP = ['computer', 'installing', 'browser', 'locked', 'saved', 'forked'];
const start = async ({ origin, code, run, tell }) => {
  for (const name of SETUP) {
    tell({ type: 'stage', name });
    await new Promise(r => setTimeout(r, +(process.env.SETUP_MS ?? 700)));
  }
  const eyes = new Eyes({ origin, chrome: CHROME });
  try {
    await explore({
      origin,
      code,
      send: c => eyes.do(c),
      brain: guide,
      lessons: makeLessons({ memory, open: true, keep: !!run.regular }),
      tell,
    });
  } finally {
    await eyes.close();
  }
};
const after = async (r, tell) => {
  for (const n of await memory.fixes(r.results, r.id, r.events.find(e => e.type === 'built')?.stack)) tell({ type: 'fix', ...n });
};
const runs = new Runs({ dir: join(DATA, 'runs'), start, after }),
  regulars = new Regulars({ file: join(DATA, 'regulars.json'), runs, owns, memory, onRound: () => notes.leave() });
const practice = { origin: await listen(diary({ code: 'demo', leaky: process.env.LEAKY !== '0' })), code: 'demo' };
regulars.add({
  ...practice,
  mine: true,
  name: 'Dear Diary',
  about: 'A diary that loads its pages with a script. Every page has a numbered address.',
});
for (const g of Object.values(GROUND))
  regulars.add({ origin: await listen(g.make({ code: 'demo' })), code: 'demo', mine: true, name: g.name, about: g.about });

const owner = new Owner({ file: join(DATA, 'owner.json'), memory, io, name: process.env.OWNER ?? 'Miracle' }),
  notes = new Notes({ file: join(DATA, 'note.json'), regulars });
const desk = makeDesk({
  keys: makeKeys(DATA),
  regulars,
  runs,
  bob: new Bob({ regulars, runs, memory, model, notes, owner }),
  notes,
  owner,
  memory,
  talkFile: join(DATA, 'talk.json'),
  voice,
  ears,
  io,
  check: async a => new URL(a).origin,
  owned: owns,
});
// LOCAL_APPS=1 lets you give him an app on this computer (an http://127.0.0.1 address), which Fly never would.
home({
  runs,
  regulars,
  desk,
  voice,
  nightKey: NIGHT_KEY,
  practice,
  ...(process.env.LOCAL_APPS && { check: async t => new URL(t).origin }),
}).listen(PORT, () =>
  console.log(`http://127.0.0.1:${PORT}\nYour desk: http://127.0.0.1:${PORT}/desk#t=${makeTicket(DATA)}`),
);
