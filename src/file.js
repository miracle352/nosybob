// Box. One folder, one plain report per run. Says what was checked and when, never what the note said.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { verdict } from './runs.js';
const TITLE = {
  leaked: 'Bob got in.',
  held: "Bob couldn't get in this time. That is not a promise the app is safe.",
  unfinished: 'Not finished. Do not count this as a pass.',
};
export function report(r, notes = []) {
  const text = [
    `NOSY BOB REPORT`,
    ``,
    `App: ${r.origin}`,
    `Run: ${r.id}`,
    `Started: ${r.at}`,
    ``,
    TITLE[verdict(r.results)],
    ``,
    ...r.results.map(x => `[${x.verdict}] ${x.check} (${x.why})`),
    ...(notes.length ? ['', 'WHAT TO DO', ...notes.filter(n => n.fix).map(n => `- ${n.body}\n  ${n.fix}`)] : []),
    '',
  ].join('\n');
  return text + `\nSHA-256 of everything above: ${createHash('sha256').update(text).digest('hex')}\n`;
}
export function makeFiler({ url, folder = 'Nosy Bob', pause = 1500 }) {
  const call = async (path, o = {}) => {
    const r = await fetch(url + path, { signal: AbortSignal.timeout(20_000), ...o }),
      t = await r.text();
    if (!r.ok) throw Object.assign(new Error(`Box ${path}: ${r.status} ${t.slice(0, 200)}`), { status: r.status, body: t });
    return JSON.parse(t);
  };
  const again = async (f, left = 1) => {
    try {
      return await f();
    } catch (e) {
      if (!(e.status >= 500) || !left) throw e;
      await new Promise(r => setTimeout(r, pause));
      return again(f, left - 1);
    }
  }; // its sign-in is sometimes briefly unreachable
  let id;
  const where = () =>
    (id ??= (async () => {
      try {
        return (
          await again(() =>
            call('/2.0/folders', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ name: folder, parent: { id: '0' } }),
            }),
          )
        ).id;
      } catch (e) {
        if (e.status !== 409) throw e;
        const c = JSON.parse(e.body).context_info?.conflicts;
        return (Array.isArray(c) ? c[0] : c).id;
      }
    })().catch(e => {
      id = null;
      throw e;
    }));
  return async (r, notes) => {
    const parent = await where(),
      name = `${r.at.slice(0, 16).replace(':', '-')} ${verdict(r.results)} ${r.id.slice(0, 8)}.txt`,
      form = new FormData();
    form.append('attributes', JSON.stringify({ name, parent: { id: parent } }));
    form.append('file', new Blob([report(r, notes)], { type: 'text/plain' }), name);
    await again(() => call('/upload/files/content', { method: 'POST', body: form })).catch(e => {
      if (e.status !== 409) throw e;
    });
    /* 409: an earlier try did land */ return { name };
  };
}
// Fly sometimes can't reach Box's sign-in for a while. Reports wait on disk and go up when it's back.
export function makeTray({ file, filer, find, filed, every = 60_000 }) {
  let list = [];
  try {
    list = JSON.parse(readFileSync(file));
  } catch {}
  const save = () => writeFileSync(file, JSON.stringify(list));
  let busy;
  const empty = () =>
    (busy ??= (async () => {
      for (const x of [...list]) {
        const r = find(x.id);
        if (r) filed(r, await filer(r, x.notes));
        list = list.filter(y => y !== x);
        save();
      }
    })()
      .catch(e => console.error(`${list.length} waiting for Box: ${e.message}`))
      .finally(() => {
        busy = null;
      }));
  const t = setInterval(() => list.length && empty(), every);
  t.unref();
  return {
    put(id, notes) {
      list.push({ id, notes });
      list = list.slice(-200);
      save();
    },
    empty,
    get waiting() {
      return list.length;
    },
  };
}
