// Bob's desk: the screen you actually use. The owner sees their own apps and can give orders.
// Anybody else sits at the same desk as a guest, with the practice apps only.
import { randomBytes } from 'node:crypto';
import { AUDIO } from './voice.js';

const DAY = 864e5,
  no = (status, message) => Object.assign(new Error(message), { status });

export function makeDesk({
  keys,
  regulars,
  runs,
  bob,
  notes,
  owner,
  memory,
  voice,
  ears,
  mail,
  talkFile,
  io,
  check,
  owned,
  practiceCode,
  limits = { person: 20, everyone: 400 },
}) {
  let talk = [];
  try {
    talk = JSON.parse(io.readFileSync(talkFile));
  } catch {}
  const keep = m => {
    talk = [...talk, m].slice(-60);
    io.writeFileSync(talkFile, JSON.stringify(talk), { mode: 0o600 });
  };
  const spoken = new Map(), // his spoken answers, for ten minutes
    found = new Map(); // what visitors searched for, for five minutes
  let used = new Map(),
    since = Date.now();
  const spend = (who, isOwner) => {
    // Every message can cost a model call. The owner pays for his own and is never locked out by a busy day of visitors.
    if (isOwner) return;
    if (Date.now() - since > DAY) {
      used = new Map();
      since = Date.now();
    }
    const all = [...used.values()].reduce((a, b) => a + b, 0),
      n = used.get(who) ?? 0;
    if (all >= limits.everyone || n >= limits.person)
      throw no(429, 'Bob has talked enough for today. He needs his voice for tonight.');
    used.set(who, n + 1);
  };
  const apps = isOwner => regulars.all.filter(a => a.mine || (isOwner && a.owner));
  const mustSee = (id, isOwner) =>
    apps(isOwner).find(a => a.id === id) ??
    (() => {
      throw no(404, 'That app is not on this desk.');
    })();

  /** Send him somewhere now. A guest's visit counts against the same daily limits as any other live run. */
  function send(a, { isOwner, who }) {
    if (regulars.out.has(a.id)) return; // he's already there, so nobody spends a visit on it
    if (!isOwner) runs.allow(who);
    regulars
      .visit(a, isOwner ? 'asked' : 'guest')
      .then(() => notes.leave())
      .catch(e => console.error('visit:', e.message));
  }

  return {
    talk: () => talk,
    async handle({ method, parts, query, body, type, cookie, who, reply, stream }) {
      const isOwner = keys.knows(cookie),
        [what, id, verb] = parts,
        ctx = { isOwner, who };
      const own = () => {
        if (!isOwner) throw no(403, 'Only the owner can do that.');
      };

      if (method === 'GET' && !what)
        return reply(200, {
          you: isOwner ? 'owner' : 'guest',
          name: isOwner ? owner.name : '',
          note: notes.for(isOwner),
          apps: apps(isOwner).map(a => regulars.desk(a, isOwner)),
          talk: isOwner ? talk.slice(-30) : [],
          told: isOwner ? owner.all.slice(-20).reverse() : [],
          can: { chat: !!bob.model, remember: !!memory, speak: !!voice, hear: !!ears, go: !!runs.start, mail: !!mail?.ready },
          on: runs.now?.regular ?? null,
        });
      if (method === 'POST' && what === 'in') {
        const set = keys.enter(body.ticket ?? '');
        if (!set) throw no(403, 'That link has been used or is too old. Run "node up.js desk" for a new one.');
        return reply(200, { you: 'owner' }, { 'set-cookie': set });
      }
      if (method === 'POST' && what === 'out') return reply(200, { you: 'guest' }, { 'set-cookie': keys.leave(cookie) });

      if (method === 'POST' && what === 'talk') {
        const text = String(body.text ?? '')
          .trim()
          .slice(0, 600);
        if (!text) throw no(400, 'Say something first.');
        spend(who, isOwner);
        const before = isOwner
          ? talk
          : (Array.isArray(body.talk) ? body.talk : [])
              .slice(-8)
              .map(m => ({ from: m?.from === 'bob' ? 'bob' : 'you', text: String(m?.text ?? '').slice(0, 600) }));
        const out = stream();
        if (isOwner) keep({ from: 'you', text, at: new Date().toISOString() });
        const r = await bob
          .reply({
            text,
            talk: before,
            owner: isOwner,
            tell: doing => out.send({ doing }),
            start: runs.start && (a => send(a, ctx)),
          })
          .catch(
            e => (
              console.error('bob:', e.message),
              { say: 'Sorry, I lost my train of thought. Ask me again in a minute.', cards: [], by: 'code' }
            ),
          );
        if (isOwner) keep({ from: 'bob', text: r.say, at: new Date().toISOString() });
        // You spoke to him, so he answers out loud. If his voice fails you still get the words.
        if (body.aloud && voice)
          try {
            const id = randomBytes(12).toString('hex');
            spoken.set(id, await voice(r.say, false));
            setTimeout(() => spoken.delete(id), 600_000).unref?.();
            for (const old of [...spoken.keys()].slice(0, -40)) spoken.delete(old);
            r.audio = `/api/desk/aloud/${id}`;
          } catch (e) {
            console.error('voice:', e.message);
          }
        return out.end(r);
      }
      // You talked to him. The clip goes to Deepgram and comes back as words, which you then send like anything you typed.
      if (method === 'POST' && what === 'hear') {
        if (!ears) throw no(503, "He can't hear right now.");
        const kind = String(type ?? '')
          .split(';')[0]
          .trim()
          .toLowerCase();
        if (!AUDIO.test(kind)) throw no(415, 'Send a sound recording.');
        if (!body.length) throw no(400, 'That recording was empty.');
        spend(who, isOwner);
        const names = ['Bob', ...apps(isOwner).map(a => regulars.title(a))];
        return reply(200, { text: (await ears(body, kind, names)).slice(0, 600) });
      }
      if (method === 'GET' && what === 'aloud' && id) {
        const b = spoken.get(id);
        if (!b) throw no(404, 'That has gone.');
        return reply(200, b, {}, 'audio/mpeg');
      }
      if (method === 'GET' && what === 'search') {
        // The desk shows an example search to every visitor who scrolls down, so a visitor's question is answered once
        // and kept for a few minutes. The owner always gets a fresh answer.
        const q = String(query.get('q') ?? '')
            .trim()
            .toLowerCase()
            .slice(0, 300),
          kept = !isOwner && found.get(q);
        if (kept && Date.now() - kept.at < 300_000) return reply(200, { hits: kept.hits });
        spend(who, isOwner);
        const hits = await bob.search(q, isOwner);
        if (!isOwner) found.set(q, { at: Date.now(), hits });
        for (const old of [...found.keys()].slice(0, -200)) found.delete(old);
        return reply(200, { hits });
      }
      if (method === 'GET' && what === 'voice' && voice)
        return reply(200, await voice(notes.for(isOwner).text), {}, 'audio/mpeg');
      if (method === 'POST' && what === 'round') {
        own();
        if (!runs.start) throw no(503, "He can't go out right now.");
        regulars.round().catch(e => console.error('round:', e.message));
        return reply(202, { going: true });
      }
      if (method === 'POST' && what === 'told') {
        own();
        const t = String(body.text ?? '')
          .trim()
          .slice(0, 300);
        if (body.forget) owner.forget(body.forget);
        else if (t) await owner.tell(t);
        return reply(200, { told: owner.all.slice(-20).reverse() });
      }

      if (method === 'POST' && what === 'apps' && !id) {
        own();
        const { app, code, name, repo } = body;
        if (typeof app !== 'string' || typeof code !== 'string' || !/^[\w-]{12,80}$/.test(code))
          throw no(400, 'Give the address of your app and the code you put on it.');
        if (repo && !/^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(repo)) throw no(400, 'Write the repo as owner/name.');
        let origin;
        try {
          origin = await check(app);
        } catch (e) {
          throw no(400, e.message);
        }
        if (!(await owned(origin, code)))
          throw no(
            403,
            "I couldn't find your code at /.well-known/nosybob.txt on that app. Put it there, deploy, and try again.",
          );
        const a = regulars.add({
          origin,
          code,
          owner: true,
          name:
            String(name ?? '')
              .trim()
              .slice(0, 40) || undefined,
          repo: repo || undefined,
        });
        return reply(201, regulars.desk(a, true));
      }
      if (what === 'apps' && id && method === 'POST') {
        const a = mustSee(id, isOwner);
        if (verb === 'visit') {
          if (!runs.start) throw no(503, "He can't go out right now.");
          send(a, ctx);
          return reply(202, { going: true });
        }
        own();
        if (verb === 'allow') {
          const known = new Set([...(a.allowed ?? []), ...a.nights.flatMap(n => [...n.leaks, ...(n.allowed ?? [])])]);
          if (!known.has(body.shape)) throw no(400, 'He never found that one.');
          regulars.allow(a, body.shape, body.on !== false);
          await notes.leave();
          return reply(200, regulars.desk(a, true));
        }
        if (verb === 'stop') {
          if (a.mine) throw no(400, 'That one is for practice, it stays.');
          regulars.drop(a.id);
          return reply(200, { gone: true });
        }
      }
      throw no(404, 'Not found');
    },
  };
}
