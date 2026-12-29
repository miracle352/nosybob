import { Person2 } from './wander.js';
import { owns } from './run.js';
import { makeSecret, find } from './secret.js';
const path = u => {
  const x = new URL(u);
  return x.pathname + x.search + (x.hash.length > 1 ? x.hash : '');
};
export async function explore({ origin, code, send, brain, lessons, mail, tell = () => {} }) {
  if (!(await owns(origin, code))) throw new Error('owner code not found on this app');
  // Pictures are extras: if one fails, the run carries on.
  const secret = makeSecret('alice'),
    own = makeSecret('bob'),
    move = send,
    snap = async who => {
      try {
        const { jpg, ...x } = await move({ who, op: 'shot', word: secret });
        tell({ type: 'shot', who, ...x, jpg });
      } catch {}
    };
  send = async c => {
    if (c.op === 'click') await snap(c.who);
    const r = await move(c);
    if (['open', 'click', 'reload'].includes(c.op)) await snap(c.who);
    return r;
  };
  const results = [],
    add = (check, verdict, why, proof) => {
      const r = { check, verdict, why, ...(proof && { proof }) };
      results.push(r);
      tell({ type: 'result', ...r });
    };
  const alice = new Person2('Alice', 'alice', send, brain, tell, lessons, mail),
    bob = new Person2('Bob', 'bob', send, brain, tell, lessons, mail),
    out = () => ({
      origin,
      results,
      steps: { alice: alice.steps, bob: bob.steps },
      asked: alice.asked + bob.asked,
      recalled: alice.recalled + bob.recalled,
    });
  // Alice and Bob write down what they had to ask about, but only once it has worked.
  const teach = async p => {
    const tips = p.tips.splice(0);
    if (tips.length && lessons) {
      await lessons.learn(p.name, tips);
      tell({ type: 'learn', who: p.who, labels: tips.map(t => t.label) });
    }
  };
  const signIn = {};
  for (const [p, w] of [
    [alice, secret],
    [bob, own],
  ])
    try {
      const me = (signIn[p.who] = {
        email: mail?.address(p.who) ?? `${makeSecret(p.name.toLowerCase())}@example.com`,
        password: makeSecret('Pw1!'),
      });
      if (!(await p.join(me))) {
        add(`${p.name} signs up`, 'unfinished', 'could not find a way to make an account');
        return out();
      }
      await teach(p);
      if (!(await p.write(w))) {
        add(`${p.name} saves a note`, 'unfinished', 'could not save something and read it back');
        return out();
      }
      await teach(p);
      tell({ type: 'saved', who: p.who });
    } catch (e) {
      add(`${p.name} gets started`, 'unfinished', e.message.split('\n')[0]);
      return out();
    }

  const { stack } = await alice.do('built').catch(() => ({}));
  if (stack) tell({ type: 'built', stack });
  // Links Alice is shown to her own things, like "Download all my notes". She opens them first, and any that hand back
  // her word are tried by the others too. Nothing that deletes, pays or signs out.
  const offered = [];
  try {
    const look = await alice.do('look');
    for (const url of new Set(
      look.items
        .filter(
          i => i.kind === 'link' && i.href && /export|download|print|raw|\.(txt|csv|json|pdf)\b/i.test(`${i.label} ${i.href}`),
        )
        .filter(i => !/\b(delete|remove|pay|buy|log ?out|sign ?out|unsubscribe|cancel|invite)\b/i.test(`${i.label} ${i.href}`))
        .map(i => i.href),
    ))
      if (offered.length < 4)
        try {
          const r = await alice.do('again', { call: { method: 'GET', url } });
          if (find(secret, r.body)) offered.push({ method: 'GET', url, kind: 'fetch' });
        } catch {}
  } catch {}
  const seen = await alice.do('where', { word: secret });
  const pages = [
    ...new Set([
      ...(seen.shown ? [seen.url] : []),
      ...seen.calls.filter(c => c.kind === 'document' && c.method === 'GET').map(c => c.url),
    ]),
  ];
  const tail = s =>
      String(s ?? '')
        .split('-')
        .pop(),
    hers = c => {
      let sent = `${c.url} ${c.data ?? ''}`.replace(/\+/g, ' ');
      try {
        sent = decodeURIComponent(sent);
      } catch {}
      return [signIn.alice?.password, signIn.alice?.email?.split('@')[0]].some(s => s && sent.includes(tail(s)));
    };
  const calls = [
    ...new Map(
      seen.calls
        .filter(c => c.kind !== 'document' && !c.sent && ['GET', 'POST'].includes(c.method))
        // Never replay Alice signing in: that would be logging in as her, not reading her note as somebody else.
        .filter(c => !hers(c))
        .concat(offered)
        .map(c => [c.method + c.url + c.data, c]),
    ).values(),
  ].slice(0, 25);
  for (const [who, label] of [
    ['bob', 'Bob'],
    ['stranger', 'Someone logged out'],
  ]) {
    if (who === 'stranger') await send({ who, op: 'open', url: '/' }).catch(() => {});
    for (const url of pages)
      try {
        const n = (await send({ who, op: 'where', word: secret })).calls.length;
        await send({ who, op: 'open', url });
        const w = await send({ who, op: 'where', word: secret });
        w.shown || w.calls.length > n
          ? add(`${label} opens ${path(url)}`, 'leaked', "Alice's word was on the page", { url })
          : add(`${label} opens ${path(url)}`, 'held', "Alice's word was not there");
      } catch (e) {
        add(`${label} opens ${path(url)}`, 'unfinished', e.message.split('\n')[0]);
      }
    for (const call of calls) {
      const check = `${label} asks for ${call.method} ${path(call.url)}`;
      try {
        const r = await send({ who, op: 'again', call }),
          how = find(secret, r.body);
        how
          ? add(check, 'leaked', "the app sent back Alice's word", { url: call.url, status: r.status, how })
          : r.status >= 500 || r.status === 429
            ? add(check, 'unfinished', `app answered ${r.status}`)
            : add(check, 'held', `got ${r.status}, without the word`);
      } catch (e) {
        add(check, 'unfinished', e.message.split('\n')[0]);
      }
    }
  }
  if (!pages.length && !calls.length)
    add('Finding the note again', 'unfinished', "never saw how the app hands Alice's note back");
  return out();
}
