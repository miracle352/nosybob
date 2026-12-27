import test from 'node:test';
import assert from 'node:assert/strict';
import { pretendPinecone } from '../demo/pretend.js';
import { FIXES, fixFor } from '../src/fixes.js';
import { makeLessons } from '../src/lessons.js';
import { describe, makeMemory } from '../src/memory.js';
import { stackIn } from '../src/stack.js';
import { Person2 } from '../src/wander.js';

const R = (check, verdict = 'leaked') => ({ check, verdict, why: 'w' });

test('makes its index once, with one field searched by word and by meaning', async () => {
  const p = await pretendPinecone({ slow: 1 }),
    m = makeMemory({ url: p.url, wait: 1 });
  await Promise.all([m.open(), m.open()]);
  assert.equal(p.made, 1);
  const { schema } = p.calls.find(c => c.url === '/indexes').body;
  assert.ok(schema.fields.body.full_text_search && schema.fields.body.embed);
  assert.equal(p.shelves.fixes.size, FIXES.length);
  p.stop();
});
test('finds the fix for the leak and the stack, and counts earlier runs', async () => {
  const p = await pretendPinecone(),
    m = makeMemory({ url: p.url, wait: 1 }),
    rs = [R('Bob asks for GET /notes/1'), R('Someone logged out asks for GET /notes/1'), R('Bob asks for GET /notes', 'held')];
  const a = await m.fixes(rs, 'r1'),
    b = await m.fixes(rs, 'r2', 'Supabase');
  assert.deepEqual(
    a.map(x => x.seen),
    [0, 0],
  );
  assert.deepEqual(
    b.map(x => x.seen),
    [1, 1],
  );
  assert.equal(a[0].fix, fixFor('link').fix);
  assert.equal(a[1].fix, fixFor('door').fix);
  assert.match(b[0].fix, /row level security/);
  assert.equal(b[0].stack, 'Supabase');
  const q = p.calls.findLast(c => c.url.includes('/fixes/documents/search')).body;
  assert.deepEqual(
    q.score_by.map(c => c.type),
    ['text', 'embed'],
  );
  assert.equal(q.fusion.type, 'rrf');
  p.stop();
});
test('works on a project without fused search', async () => {
  const p = await pretendPinecone({ noFusion: true }),
    m = makeMemory({ url: p.url, wait: 1 });
  const [f] = await m.fixes([R('Bob asks for GET /notes/1')], 'r');
  assert.equal(f.fix, fixFor('link').fix);
  p.stop();
});
test('keeps no ids or addresses', () => {
  const d = describe(R('Bob asks for GET /u/8f14e45f-ceea-467f/notes/77?email=a@b.c'));
  assert.equal(d.shape, 'in GET /u/:id/notes/:id');
  assert.doesNotMatch(JSON.stringify(d), /8f14|77|a@b/);
});
test('names a stack only when it left a mark', () => {
  assert.equal(stackIn('https://abc.supabase.co/rest/v1/notes'), 'Supabase');
  assert.equal(stackIn('x-powered-by: Express'), 'Express');
  assert.equal(stackIn('<h1>We compared Supabase and Rails</h1>'), null);
});

const view = (...labels) => ({ title: 't', items: labels.map((label, n) => ({ n, label, kind: 'button' })) });
const person = (name, lessons, brain) => {
  const said = [];
  return Object.assign(
    new Person2(
      name,
      name.toLowerCase(),
      async () => ({}),
      brain,
      e => said.push(e),
      lessons,
    ),
    { said },
  );
};
test('Alice asks the AI once, Bob reads her note, and tomorrow nobody asks', async () => {
  const p = await pretendPinecone(),
    memory = makeMemory({ url: p.url, wait: 1 });
  let asked = 0;
  const brain = async () => {
    asked++;
    return { do: 'click', n: 1 };
  };
  const tonight = makeLessons({ memory }),
    alice = person('Alice', tonight, brain),
    bob = person('Bob', tonight, brain);
  assert.equal((await alice.think('Create a new account', view('Back again', "I'm new"), {})).n, 1);
  assert.equal(asked, 1);
  await tonight.learn('Alice', alice.tips);
  assert.equal((await bob.think('Create a new account', view("I'm new", 'Back again'), {})).n, 0);
  assert.equal(asked, 1);
  const e = bob.said.find(e => e.type === 'recall');
  assert.equal(e.from, 'Alice');
  assert.equal(e.tonight, true);
  assert.equal(e.words, 1);
  const later = person('Alice', makeLessons({ memory }), brain);
  assert.equal((await later.think('Create a new account', view('x', 'y', "I'm new"), {})).n, 2);
  assert.equal(asked, 1);
  assert.equal(later.said.find(e => e.type === 'recall').tonight, false);
  p.stop();
});
test('a lesson is only used when that button is really there, and never for deleting', async () => {
  const lessons = makeLessons();
  await lessons.learn('Alice', [
    { goal: 'g', do: 'click', label: 'Delete account' },
    { goal: 'g', do: 'click', label: "I'm new" },
  ]);
  const seen = [],
    bob = person('Bob', lessons, async q => {
      seen.push(q);
      return { do: 'stuck' };
    });
  assert.equal(await bob.think('g', view('Delete account', 'Start here'), {}), null);
  assert.ok(seen[0].hints.includes("I'm new"));
});
test('a secret word never becomes a lesson', async () => {
  const p = await pretendPinecone(),
    l = makeLessons({ memory: makeMemory({ url: p.url, wait: 1 }) });
  await l.learn('Bob', [{ goal: 'g', do: 'click', label: '(private)' }]);
  assert.equal(p.shelves.ways?.size ?? 0, 0);
  p.stop();
});
