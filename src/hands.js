// Runs on Alice's or Bob's own computer. Sends one request, keeps that person's cookies on that disk.
import { readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const MAX = 2_000_000;
export async function send(jar, { url, method = 'GET', body, at, timeout = 10_000 }) {
  if (at) await new Promise(r => setTimeout(r, Math.max(0, at - Date.now()))); // lets two people click at the same moment
  const late = at ? Date.now() - at : 0;
  const res = await fetch(url, {
    method,
    redirect: 'manual',
    signal: AbortSignal.timeout(timeout),
    headers: {
      ...(body && { 'content-type': 'application/json' }),
      ...(Object.keys(jar).length && {
        cookie: Object.entries(jar)
          .map(c => c.join('='))
          .join('; '),
      }),
    },
    body: body && JSON.stringify(body),
  });
  for (const c of res.headers.getSetCookie()) {
    const [k, ...v] = c.split(';')[0].split('=');
    jar[k.trim()] = v.join('=');
  }
  const text = await res.text();
  return { status: res.status, text: text.slice(0, MAX), cut: text.length > MAX, late };
}
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const { jar: file, ...req } = JSON.parse(process.argv[2]);
  let jar = {};
  try {
    jar = JSON.parse(readFileSync(file));
  } catch {}
  try {
    const out = await send(jar, req);
    writeFileSync(file, JSON.stringify(jar), { mode: 0o600 });
    console.log(JSON.stringify(out));
  } catch (e) {
    console.log(JSON.stringify({ error: e.cause?.code ?? e.message }));
  }
}
