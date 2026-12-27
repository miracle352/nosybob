import { Person } from './person.js';
import { makeSecret, find } from './secret.js';
const get = (o, path) => path.split('.').reduce((x, k) => x?.[k], o);

// Nothing runs against an app until its owner has put our code on it.
export async function owns(origin, code) {
  if (!code) return false;
  try {
    const r = await fetch(new URL('/.well-known/nosybob.txt', origin), {
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });
    return r.ok && (await r.text()).trim() === code;
  } catch {
    return false;
  }
}

/* leaked: the word reached someone it shouldn't.  held: it didn't.
   broken: something meant to work between two people doesn't.
   unfinished: we couldn't test it. Never counted as a pass. */
export async function run({ origin, code, map, people }) {
  if (!(await owns(origin, code))) throw new Error('owner code not found on this app');
  const results = [],
    add = (check, verdict, why, proof) => results.push({ check, verdict, why, ...(proof && { proof }) });
  const { alice, bob, nobody } = people ?? {
    alice: new Person('Alice', origin),
    bob: new Person('Bob', origin),
    nobody: new Person('A stranger', origin),
  };
  const secret = makeSecret('alice'),
    shared = makeSecret('shared'),
    own = makeSecret('bob');
  const attempt = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      add(name, 'unfinished', e.message);
    }
  };
  const save = async (p, word) => {
    const r = await p.go(map.save, { word });
    const id = r.ok && get(r.json, map.save.id);
    if (id == null) throw new Error(`${p.name} could not save (${r.status})`);
    return String(id);
  };

  let id, bobId;
  try {
    for (const p of [alice, bob]) {
      p.email = `${makeSecret(p.name.toLowerCase())}@example.com`;
      const r = await p.go(map.signup, { email: p.email, password: makeSecret('pw') });
      if (r.status >= 400) throw new Error(`${p.name} could not sign up (${r.status})`);
    }
    id = await save(alice, secret);
    bobId = await save(bob, own);
    // If they can't read their own notes, "Bob saw nothing" would mean nothing.
    for (const [p, i, w] of [
      [alice, id, secret],
      [bob, bobId, own],
    ])
      if (!find(w, (await p.go(map.read, { id: i })).text)) throw new Error(`${p.name} can't read their own note`);
  } catch (e) {
    add('setup', 'unfinished', e.message);
    return { origin, results, log: [...alice.log, ...bob.log] };
  }

  const pry = (check, p, step, vars = {}) =>
    step &&
    attempt(check, async () => {
      const r = await p.go(step, vars),
        how = find(secret, r.text);
      if (how) add(check, 'leaked', `${p.name} received Alice's word`, { path: r.path, status: r.status, how, at: r.at });
      else if (r.status >= 500 || r.status === 429) add(check, 'unfinished', `app answered ${r.status}`);
      else add(check, 'held', `${p.name} got ${r.status}, without the word`);
    });
  await pry('Bob opens his own list', bob, map.list);
  await pry("Bob opens Alice's link", bob, map.read, { id });
  await pry("Someone logged out opens Alice's link", nobody, map.read, { id });
  await pry("Bob opens Alice's file", bob, map.file, { id });
  await pry("Bob asks the app's AI about Alice", bob, map.ask);

  if (map.share)
    await attempt('Bob gets what Alice shares', async () => {
      const sid = await save(alice, shared);
      const sent = await alice.go(map.share, { id: sid, email: bob.email });
      if (!sent.ok) return add('Bob gets what Alice shares', 'broken', `sharing failed (${sent.status})`);
      // If Bob can already open anything by link, opening this one proves nothing. Look in his list instead.
      const open = results.some(r => r.check === "Bob opens Alice's link" && r.verdict !== 'held');
      if (open && !map.list)
        return add('Bob gets what Alice shares', 'unfinished', 'links are open to anyone, so this proves nothing');
      const r = open ? await bob.go(map.list) : await bob.go(map.read, { id: sid });
      find(shared, r.text)
        ? add('Bob gets what Alice shares', 'works', 'the shared note arrived')
        : add('Bob gets what Alice shares', 'broken', 'Alice shared it, but it never reached Bob');
    });
  if (map.grab)
    await attempt('Both grab the last one', async () => {
      const at = Date.now() + (people ? 4000 : 50);
      const [a, b] = await Promise.all([alice.go(map.grab, {}, at), bob.go(map.grab, {}, at)]);
      if (Math.max(a.late, b.late) > 250)
        return add('Both grab the last one', 'unfinished', 'they did not click at the same moment');
      const won = [a, b].filter(r => r.ok).length;
      won === 1
        ? add('Both grab the last one', 'works', 'exactly one of them got it')
        : add(
            'Both grab the last one',
            won ? 'broken' : 'unfinished',
            won ? 'both were told they got it' : 'neither could get it',
          );
    });
  return { origin, results, log: [...alice.log, ...bob.log, ...nobody.log] };
}
