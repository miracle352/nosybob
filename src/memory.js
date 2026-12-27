// Bob's memory. One Pinecone index, five shelves (namespaces), all searched the same way:
// by the exact words and by the meaning at once, and Pinecone merges the two rankings.
//
//   fixes   how to close each kind of leak, for the stack the app is built on
//   seen    the shape of every leak he has met. Never the app, the ids or the note
//   ways    buttons that worked. Alice writes here, Bob reads it, and nobody has to ask the AI twice
//   nights  what happened on each visit to your own apps
//   owner   things you told him
import { createHash } from 'node:crypto';
import { FIXES, LEAKS, fixFor } from './fixes.js';

const id = (...parts) => createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 32);
const tidy = p =>
  p
    .replace(/[?#].*$/, '')
    .split('/')
    .map(x => (/\d|^[A-Za-z_-]{20,}$/.test(x) ? ':id' : x))
    .join('/') || '/';
export const plain = s =>
  String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}+]+/gu, ' ')
    .trim();

/** What happened in one check, with the app's name, ids and contents left out. */
export function describe(result) {
  const out = result.check.startsWith('Someone'),
    ask = /asks for (GET|POST) (\S+)/.exec(result.check),
    page = / opens (\S+)/.exec(result.check);
  const to = tidy(ask?.[2] ?? page?.[1] ?? '/'),
    item = to.includes(':id') || /#./.test(page?.[1] ?? '');
  const kind = out ? 'door' : item ? 'link' : 'list';
  const body = out
    ? "Someone who is logged out, with no account, read another person's private item" +
      (ask ? ' by asking the server directly.' : ' on a page.')
    : kind === 'link'
      ? "A signed-in person opened another person's private item " + (ask ? 'by its id.' : 'by its link.')
      : ask
        ? 'A list sent to a signed-in person included a private item belonging to someone else.'
        : 'A page any signed-in person can open showed a private item belonging to someone else.';
  return { shape: `${out ? 'out' : 'in'} ${ask?.[1] ?? 'PAGE'} ${to}`, kind, body };
}

export function makeMemory({ url, index = 'nosybob-notes', wait = 3000 }) {
  async function call(method, path, body) {
    const r = await fetch(url + path, {
      method,
      headers: { 'content-type': 'application/json', 'x-pinecone-api-version': '2026-10' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await r.text();
    if (!r.ok)
      throw Object.assign(new Error(`Pinecone ${method} ${path}: ${r.status} ${text.slice(0, 200)}`), { status: r.status });
    return text ? JSON.parse(text) : {};
  }

  let ready;
  const open = () =>
    (ready ??= (async () => {
      let i = await call('GET', `/indexes/${index}`).catch(e => {
        if (e.status !== 404) throw e;
      });
      // One field, searched two ways: its words as they are, and what they mean.
      i ??= await call('POST', '/indexes', {
        name: index,
        deployment: { deployment_type: 'managed', cloud: 'aws', region: 'us-east-1' },
        schema: {
          fields: { body: { type: 'string', full_text_search: { language: 'en' }, embed: { model: 'llama-text-embed-v2' } } },
        },
      });
      for (let n = 0; !i.status?.ready; n++) {
        if (n > 40) throw new Error('Pinecone index never became ready');
        await new Promise(r => setTimeout(r, wait));
        i = await call('GET', `/indexes/${index}`);
      }
      await put('fixes', FIXES);
    })().catch(e => {
      ready = null;
      throw e;
    }));

  const put = (shelf, documents) => call('POST', `/indexes/${index}/namespaces/${shelf}/documents/upsert`, { documents });

  /** Fused search. Each hit says where it came in each ranking: `words` and `meaning` are 1 for first place, null for nowhere. */
  let fused = true;
  async function look(shelf, query, { top = 5, fields = [], filter } = {}) {
    const words = plain(query),
      base = { top_k: top, include_fields: ['body', ...fields], ...(filter && { filter }) };
    const meaning = { type: 'embed', field: 'body', query: String(query).slice(0, 2000) };
    const go = async q =>
      (await call('POST', `/indexes/${index}/namespaces/${shelf}/documents/search`, { ...base, ...q })).matches ?? [];
    try {
      if (fused && words)
        try {
          return (
            await go({
              score_by: [
                { type: 'text', alias: 'words', fields: ['body'], query: words.slice(0, 2000) },
                { ...meaning, alias: 'meaning' },
              ],
              fusion: { type: 'rrf', include_scores: true },
            })
          ).map(m => ({ ...m, words: m._clauses?.[0]?.rank ?? null, meaning: m._clauses?.[1]?.rank ?? null }));
        } catch (e) {
          if (e.status !== 412) throw e;
          fused = false;
        } // 412: this project has no fused search
      return (await go({ score_by: [meaning] })).map((m, i) => ({ ...m, words: null, meaning: i + 1 }));
    } catch (e) {
      if (e.status === 404) return [];
      throw e;
    } // nothing on that shelf yet
  }

  /** For each kind of leak in a run: how to fix it on this stack, and how many earlier runs had the same one. */
  async function fixes(results, run, stack = null) {
    await open();
    const leaks = [
        ...new Map(
          results
            .filter(r => r.verdict === 'leaked')
            .map(r => {
              const d = describe(r);
              return [d.shape, d];
            }),
        ).values(),
      ],
      out = [];
    for (const d of leaks) {
      const hit = (
        await look('fixes', `${stack ?? 'Any app'}. ${LEAKS[d.kind]}`, {
          top: 3,
          fields: ['fix', 'kind', 'stack'],
          filter: { stack: { $in: [stack ?? 'any', 'any'] } },
        })
      ).find(h => h.kind === d.kind);
      const before = await look('seen', d.body, { top: 100, fields: ['run'], filter: { shape: { $eq: d.shape } } });
      out.push({
        body: d.body,
        fix: (hit ?? fixFor(d.kind, stack)).fix,
        ...(stack && { stack }),
        seen: new Set(before.map(m => m.run)).size,
        ...(hit && { words: hit.words, meaning: hit.meaning }),
      });
    }
    if (leaks.length)
      await put(
        'seen',
        leaks.map(({ shape, body }) => ({ _id: id(run, shape), shape, body, run })),
      );
    return out.filter((x, i) => out.findIndex(y => y.fix === x.fix) === i);
  }

  return {
    open,
    fixes,
    look: async (...a) => {
      await open();
      return look(...a);
    },
    /** A lesson about finding the way: "Create a new account" worked by clicking "I'm new". */
    learn: async list => {
      if (!list.length) return;
      await open();
      await put(
        'ways',
        list.map(w => ({ _id: id(w.goal, w.do, plain(w.label)), body: `${w.goal}: ${w.do} "${w.label}"`, ...w })),
      );
    },
    ways: async (goal, labels) => {
      await open();
      return look('ways', `${goal}: ${labels.slice(0, 30).join(', ')}`, {
        top: 10,
        fields: ['goal', 'label', 'do', 'with', 'who', 'app'],
        filter: { goal: { $eq: goal } },
      });
    },
    night: async n => {
      await open();
      await put('nights', [{ _id: n.run, ...n }]);
    },
    tell: async (body, at = new Date().toISOString()) => {
      await open();
      await put('owner', [{ _id: id(body), body, at }]);
    },
  };
}
