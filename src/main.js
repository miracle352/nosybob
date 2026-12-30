// Starts everything on the Sprite Bob lives on: nosybob-home.
import * as io from 'node:fs';
import { randomBytes } from 'node:crypto';
import { GROUND } from '../demo/ground.js';
import { Bob, Owner } from './bob.js';
import { makeBrain } from './brain.js';
import { withBrowsers, sweep } from './computers.js';
import { makeDesk } from './desk.js';
import { explore } from './explore.js';
import { makeFiler, makeTray } from './file.js';
import { makeReporter } from './github.js';
import { connectors } from './gateway.js';
import { home } from './home.js';
import { makeKeys } from './keys.js';
import { makeLessons } from './lessons.js';
import { makeMail } from './mail.js';
import { makeMemory } from './memory.js';
import { makeModel } from './model.js';
import { Notes } from './note.js';
import { Regulars } from './regulars.js';
import { owns } from './run.js';
import { Runs } from './runs.js';
import { safeOrigin } from './safe.js';
import { Sprites } from './sprites.js';
import { makeEars, makeVoice } from './voice.js';
import { noteWriter } from './words.js';

const {
  PORT = 8080,
  DATA = '/home/sprite/data',
  PRACTICE,
  CODE = 'demo',
  GATEWAY = 'http://sprite.internal/v1/gateway',
  REPO,
  SITE,
  GROUND_URL,
  OWNER = '',
  SPRITES_API,
} = process.env;
io.mkdirSync(DATA, { recursive: true });

const links = await connectors(GATEWAY);
const brain = links.custom_api && makeBrain({ url: links.custom_api }),
  model = links.custom_api && makeModel({ url: links.custom_api });
const memory = links.pinecone && makeMemory({ url: links.pinecone }),
  filer =
    links.box &&
    makeFiler({
      url: links.box,
      // The picture that proves it: Bob's (or a stranger's) screen with Alice's note on it.
      picture: r => {
        const s = r.events?.findLast(e => e.type === 'shot' && e.who !== 'alice' && e.box && e.shot);
        return s ? runs.shot(r.id, String(s.shot)) : null;
      },
      label: r => {
        const a = r.regular && regulars.all.find(x => x.id === r.regular);
        return a ? regulars.title(a) : `Visits - ${new URL(r.origin).hostname}`;
      },
    }),
  voice = links.deepgram && makeVoice({ dir: `${DATA}/voice`, url: links.deepgram }),
  ears = links.deepgram && makeEars({ url: links.deepgram });
const mail = links.agentmail && makeMail({ url: links.agentmail });
memory?.open().catch(e => console.error(e.message));
mail?.sweep().catch(e => console.error('mail:', e.message));

// Alice and Bob's computers. This token can only touch Sprites named nb-...
let token = '';
try {
  token = io.readFileSync(`${DATA}/token`, 'utf8').replace(/[^\x21-\x7e]/g, '');
} catch {}
const fly = token && new Sprites({ token, ...(SPRITES_API && { base: SPRITES_API }) });
if (fly) await sweep(fly).catch(e => console.error('sweep:', e.message));
const STAGES = {
  'Alice has a computer': 'computer',
  'Installing a browser': 'installing',
  'Alice has a browser': 'browser',
  'Her internet is locked': 'locked',
  'Saved a checkpoint': 'saved',
  'Bob has the same one': 'forked',
};
const start =
  fly &&
  (async ({ origin, code, run, tell }) => {
    // Lessons from the owner's apps are kept. A stranger's app could teach him nonsense, so those are only used for that run.
    const lessons = makeLessons({
      memory,
      keep: !!run.regular && !!(regulars.get(run.regular)?.mine || regulars.get(run.regular)?.owner),
      open: run.practice,
    });
    // The practice apps never send email, so they don't use up inboxes.
    const post =
      mail && !run.practice ? await mail.open(origin).catch(e => (console.error('mail:', e.message), undefined)) : undefined;
    try {
      return await withBrowsers(
        fly,
        origin,
        send => explore({ origin, code, send, brain, lessons, mail: post, tell }),
        m => tell({ type: 'stage', name: STAGES[m] ?? m }),
      );
    } finally {
      await post?.close();
    }
  });

// Extras after a run. If one of them is down the run still counts, and we say nothing we didn't do.
const after = async (r, tell) => {
  let notes = [];
  if (memory)
    try {
      notes = await memory.fixes(r.results, r.id, r.events.find(e => e.type === 'built')?.stack);
      for (const n of notes) tell({ type: 'fix', ...n });
    } catch (e) {
      console.error(e.message);
    }
  if (tray) {
    tray.put(r.id, notes);
    await tray.empty();
  }
};
const runs = new Runs({ dir: `${DATA}/runs`, start, after });
const tray =
  filer &&
  makeTray({
    file: `${DATA}/box.json`,
    filer,
    find: id => runs.all.get(id),
    filed: (r, f) => {
      // The desk links each app to its folder in your Box.
      const a = r.regular && regulars.all.find(x => x.id === r.regular);
      if (a && f.folder && a.box !== f.folder) {
        a.box = f.folder;
        regulars.save();
      }
      ['done', 'stopped'].includes(r.state) ? runs.late(r, { type: 'filed', ...f }) : runs.tell(r, { type: 'filed', ...f });
    },
  });
tray?.empty();

const regulars = new Regulars({
  file: `${DATA}/regulars.json`,
  runs,
  owns,
  memory,
  report: links.github && makeReporter({ url: links.github, repo: REPO, site: SITE }),
  onRound: () => notes.leave(),
});
if (PRACTICE)
  regulars.add({
    origin: PRACTICE,
    code: CODE,
    mine: true,
    name: 'Dear Diary',
    about: 'A diary that loads its pages with a script. Every page has a numbered address.',
  });
if (GROUND_URL)
  for (const [key, g] of Object.entries(GROUND))
    regulars.add({ origin: GROUND_URL.replace('{name}', key), code: CODE, mine: true, name: g.name, about: g.about });

const owner = new Owner({ file: `${DATA}/owner.json`, memory, io, name: OWNER });
const notes = new Notes({ file: `${DATA}/note.json`, regulars, write: model && noteWriter(model, owner) });
const bob = new Bob({ regulars, runs, memory, model, notes, owner, links });
const desk = makeDesk({
  keys: makeKeys(DATA),
  regulars,
  runs,
  bob,
  notes,
  owner,
  memory,
  voice,
  ears,
  mail,
  talkFile: `${DATA}/talk.json`,
  io,
  check: safeOrigin,
  owned: owns,
});

if (!io.existsSync(`${DATA}/nightkey`)) io.writeFileSync(`${DATA}/nightkey`, randomBytes(24).toString('hex'), { mode: 0o600 });
home({
  runs,
  regulars: fly && regulars,
  desk,
  nightKey: io.readFileSync(`${DATA}/nightkey`, 'utf8').trim(),
  voice,
  practice: { origin: PRACTICE, code: CODE },
}).listen(PORT, () =>
  console.log(`home on ${PORT}. runs ${start ? 'on' : 'off'}. connectors: ${Object.keys(links).join(', ') || 'none'}`),
);

// If the last note had to be the plain one, he tries again now that he's awake.
if (model && notes.last.everyone?.by === 'code') notes.leave().catch(e => console.error('note:', e.message));
