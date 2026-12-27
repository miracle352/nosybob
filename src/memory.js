// Pinecone. Two shelves: fixes (what to do about each kind of leak, found by meaning) and seen (leaks Bob has met before).
import { createHash } from 'node:crypto';
export const FIXES = [
  ['link', "A signed-in person can open another person's private item by using its link or id.", 'Before sending an item, check on the server that it belongs to the person asking. On Supabase: turn on row level security and only allow rows where user_id = auth.uid().'],
  ['open-door', "Someone who is logged out, with no account, can read a person's private item.", 'This address answers anybody. Require a signed-in session on the server for it first, then check that the item belongs to that person.'],
  ['list', "A list, feed or search result includes private items that belong to other people.", 'The list is asking the database for everything. Filter it by the signed-in person on the server, not in the page.'],
  ['page', "A private item is written into a web page that other people can open.", 'The server puts the item in the page before checking who is looking. Check the owner first, and send "not found" to everyone else.'],
].map(([_id, body, fix]) => ({ _id, body, fix }));
const tidy = p => p.replace(/[?#].*$/, '').split('/').map(x => /\d|^[A-Za-z_-]{20,}$/.test(x) ? ':id' : x).join('/') || '/';
// What happened, with the app's name, ids and contents left out.
export const describe = r => { const out = r.check.startsWith('Someone'), ask = /asks for (GET|POST) (\S+)/.exec(r.check), page = / opens (\S+)/.exec(r.check), to = tidy((ask?.[2] ?? page?.[1] ?? '/')), item = to.includes(':id') || /#./.test(page?.[1] ?? '');
  return { shape: `${out ? 'out' : 'in'} ${ask?.[1] ?? 'PAGE'} ${to}`, body: out ? "Someone who is logged out, with no account, read another person's private item" + (ask ? ' by asking the server directly.' : ' on a page.') : item || !ask ? "A signed-in person opened another person's private item " + (ask ? 'by its id.' : 'by its link.') : 'A list sent to a signed-in person included a private item belonging to someone else.' }; };
export function makeMemory({ url, index = 'nosybob', wait = 3000 }) {
  const call = async (method, path, body) => { const r = await fetch(url + path, { method, headers: { 'content-type': 'application/json', 'x-pinecone-api-version': '2026-10' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000) }), t = await r.text(); if (!r.ok) throw Object.assign(new Error(`Pinecone ${method} ${path}: ${r.status} ${t.slice(0, 200)}`), { status: r.status }); return t ? JSON.parse(t) : {}; };
  const put = (ns, documents) => call('POST', `/indexes/${index}/namespaces/${ns}/documents/upsert`, { documents }), look = (ns, q) => call('POST', `/indexes/${index}/namespaces/${ns}/documents/search`, q);
  let ready; const open = () => ready ??= (async () => {
    let i = await call('GET', `/indexes/${index}`).catch(e => { if (e.status !== 404) throw e; });
    if (!i) i = await call('POST', '/indexes', { name: index, deployment: { deployment_type: 'managed', cloud: 'aws', region: 'us-east-1' }, schema: { fields: { body: { type: 'string', embed: { model: 'llama-text-embed-v2' } } } } });
    for (let n = 0; !i.status?.ready; n++) { if (n > 40) throw new Error('Pinecone index never became ready'); await new Promise(r => setTimeout(r, wait)); i = await call('GET', `/indexes/${index}`); }
    await put('fixes', FIXES);
  })().catch(e => { ready = null; throw e; });
  return { open, async recall(results, run) {
    await open(); const leaks = [...new Map(results.filter(r => r.verdict === 'leaked').map(r => { const d = describe(r); return [d.shape, d]; })).values()], out = [];
    for (const d of leaks) { const f = (await look('fixes', { top_k: 1, include_fields: ['fix'], score_by: [{ type: 'embed', field: 'body', query: d.body }] })).matches?.[0], s = (await look('seen', { top_k: 100, include_fields: ['run'], filter: { shape: { $eq: d.shape } }, score_by: [{ type: 'embed', field: 'body', query: d.body }] }).catch(e => { if (e.status === 404) return {}; throw e; })).matches ?? [];
      out.push({ body: d.body, fix: f?.fix ?? null, seen: new Set(s.map(m => m.run)).size }); }
    if (leaks.length) await put('seen', leaks.map(d => ({ _id: createHash('sha256').update(run + d.shape).digest('hex').slice(0, 32), ...d, run })));
    return out.filter((x, i) => out.findIndex(y => y.fix === x.fix) === i); } };
}
