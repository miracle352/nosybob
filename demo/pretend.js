// Stand-ins for Pinecone and the language model, so the whole thing runs on a laptop with no keys. Used by the tests and by demo/site.js.
import http from 'node:http';
import { plain } from '../src/memory.js';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
// A few words that mean the same thing, which is as much "meaning" as a pretend index needs.
const SAME = [
  ['new', 'account', 'join', 'signup', 'register', 'hello'],
  ['write', 'save', 'raise', 'file', 'note', 'add'],
  ['leak', 'leaked', 'leaking', 'got', 'read', 'open', 'opened'],
  ['fixed', 'closed', 'shut', 'fix'],
  ['direction', 'directions', 'lost', 'button', 'way'],
];
const sense = text =>
  new Set(
    plain(text)
      .split(' ')
      .flatMap(w => {
        const i = SAME.findIndex(s => s.includes(w));
        return i < 0 ? [w] : [w, `#${i}`];
      }),
  );

export async function pretendPinecone({ slow = 0, noFusion = false } = {}) {
  const shelves = {},
    calls = [];
  let made = 0,
    polls = 0;
  const srv = http.createServer(async (q, r) => {
    let b = '';
    for await (const c of q) b += c;
    const j = b ? JSON.parse(b) : null,
      out = (s, o) => {
        r.writeHead(s, { 'content-type': 'application/json' });
        r.end(JSON.stringify(o));
      };
    calls.push({ method: q.method, url: q.url, body: j });
    if (q.headers['x-pinecone-api-version'] !== '2026-10') return out(400, { error: 'version' });
    if (q.url === '/indexes') {
      made++;
      return out(201, { status: { ready: false } });
    }
    const m = /namespaces\/(\w+)\/documents\/(\w+)/.exec(q.url);
    if (!m) return made ? out(200, { status: { ready: ++polls > slow } }) : out(404, {});
    const shelf = (shelves[m[1]] ??= new Map());
    if (m[2] === 'upsert') {
      for (const d of j.documents) shelf.set(d._id, d);
      return out(200, {});
    }
    if (!shelf.size) return out(404, {});
    if (j.fusion && noFusion) return out(412, { error: 'rank fusion is disabled' });
    if (j.score_by.length > 1 && (!j.fusion || new Set(j.score_by.map(c => c.alias)).size !== j.score_by.length))
      return out(400, { error: 'clauses need fusion and an alias each' });
    const fits = d => Object.entries(j.filter ?? {}).every(([k, c]) => ('$eq' in c ? d[k] === c.$eq : c.$in.includes(d[k]))),
      docs = [...shelf.values()].filter(fits);
    const ranks = j.score_by
      .map(c => {
        const want = c.type === 'text' ? new Set(plain(c.query).split(' ')) : sense(c.query),
          score = d => {
            const have = c.type === 'text' ? new Set(plain(d.body).split(' ')) : sense(d.body);
            return [...want].filter(w => have.has(w)).length / Math.sqrt(have.size + 1);
          };
        return docs
          .map(d => [d, score(d)])
          .filter(x => x[1] > 0)
          .sort((a, b) => b[1] - a[1])
          .map(([d, s], i) => [d._id, { rank: i + 1, score: s }]);
      })
      .map(l => new Map(l));
    const matches = docs
      .map(d => {
        const c = ranks.map(m => m.get(d._id) ?? null);
        return {
          ...d,
          _score: c.reduce((s, x) => s + (x ? 1 / (60 + x.rank) : 0), 0),
          ...(j.fusion?.include_scores && { _clauses: c }),
        };
      })
      .filter(d => d._score > 0)
      .sort((a, b) => b._score - a._score)
      .slice(0, j.top_k);
    out(200, { matches });
  });
  return {
    url: await listen(srv),
    shelves,
    calls,
    get made() {
      return made;
    },
    stop() {
      srv.close();
      srv.closeAllConnections();
    },
  };
}

/** A model you can script: `answer` gets the messages and returns the text. */
export async function pretendModel(answer) {
  const seen = [],
    srv = http.createServer(async (q, r) => {
      let b = '';
      for await (const c of q) b += c;
      const { messages, max_tokens } = JSON.parse(b);
      seen.push(messages);
      r.writeHead(200, { 'content-type': 'application/json' });
      r.end(JSON.stringify({ choices: [{ message: { content: await answer(messages, max_tokens) } }] }));
    });
  return {
    url: await listen(srv),
    seen,
    stop() {
      srv.close();
      srv.closeAllConnections();
    },
  };
}

/** Finds the helpdesk's odd buttons, the way the real one does. */
export const guide = async q => {
  const want = /account/i.test(q.goal) ? /new|hello/i : /raise|file/i,
    i = q.view.items.find(i => i.kind !== 'box' && want.test(i.label));
  return i ? { do: 'click', n: i.n } : { do: 'stuck' };
};

/** AgentMail with nobody behind it. `deliver` is what an app's mail server would do. */
export async function pretendMail({ limit = 3, noDelete = false } = {}) {
  const boxes = new Map(),
    made = [];
  let n = 0;
  const srv = http.createServer(async (q, r) => {
    let b = '';
    for await (const c of q) b += c;
    const out = (s, o) => {
        r.writeHead(s, { 'content-type': 'application/json' });
        r.end(o === undefined ? '' : JSON.stringify(o));
      },
      u = new URL(q.url, 'http://x'),
      [, , , inbox, kind, id] = u.pathname.split('/').map(decodeURIComponent);
    if (q.method === 'GET' && !inbox)
      return out(200, { count: boxes.size, inboxes: [...boxes.keys()].map(inbox_id => ({ inbox_id, email: inbox_id })) });
    if (q.method === 'POST' && !inbox) {
      if (boxes.size >= limit) return out(403, { name: 'LimitExceededError', message: 'inbox limit reached' });
      const email = `${JSON.parse(b).username}@agentmail.to`;
      boxes.set(email, []);
      made.push(email);
      return out(200, { inbox_id: email, email });
    }
    const list = boxes.get(inbox);
    if (!list) return out(404, { message: 'not found' });
    if (q.method === 'DELETE' && !kind)
      return noDelete ? out(403, { error: 'endpoint not supported by this connector' }) : (boxes.delete(inbox), out(204));
    if (q.method === 'POST' && id === 'send') {
      const m = JSON.parse(b);
      for (const to of m.to) deliver(to, m);
      return out(200, {});
    }
    if (id) {
      const m = list.find(m => m.message_id === id);
      return m ? out(200, m) : out(404, {});
    }
    // As on the real one: newest first, spam only if you ask, and no body, just a preview.
    out(200, {
      messages: [...list]
        .reverse()
        .filter(m => !m.spam || u.searchParams.get('include_spam') === 'true')
        .map(({ text, html, ...m }) => ({ ...m, preview: (text ?? '').slice(0, 40) })),
    });
  });
  const deliver = (to, m) => boxes.get(to)?.push({ message_id: `<${++n}=x@mail.example>`, ...m });
  return {
    url: await listen(srv),
    boxes,
    made,
    deliver,
    stop() {
      srv.close();
      srv.closeAllConnections();
    },
  };
}

/** Deepgram with nobody behind it. It "hears" whatever `hears` returns, and "speaks" `sound`. */
export async function pretendDeepgram({
  hears = () => 'Go to Helpdesk now.',
  sound = Buffer.from('ID3 pretend mp3'),
  noHints = false,
} = {}) {
  const heard = [],
    said = [];
  const srv = http.createServer(async (q, r) => {
    const all = [];
    for await (const c of q) all.push(c);
    const body = Buffer.concat(all),
      u = new URL(q.url, 'http://x');
    if (u.pathname === '/v1/speak') {
      said.push(JSON.parse(body).text);
      r.writeHead(200, { 'content-type': 'audio/mpeg' });
      return r.end(sound);
    }
    if (u.pathname === '/v1/listen') {
      if (noHints && u.searchParams.has('keyterm')) {
        r.writeHead(400);
        return r.end('{"err_msg":"keyterm is not supported"}');
      }
      heard.push({
        type: q.headers['content-type'],
        bytes: body.length,
        words: u.searchParams.getAll('keyterm'),
        model: u.searchParams.get('model'),
      });
      r.writeHead(200, { 'content-type': 'application/json' });
      return r.end(JSON.stringify({ results: { channels: [{ alternatives: [{ transcript: await hears(body) }] }] } }));
    }
    r.writeHead(404);
    r.end();
  });
  return {
    url: await listen(srv),
    heard,
    said,
    stop() {
      srv.close();
      srv.closeAllConnections();
    },
  };
}
