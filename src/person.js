// One person: their own cookies and their own record of everything the app sent them.
export class Person {
  constructor(name, origin, { timeout = 10_000 } = {}) {
    Object.assign(this, { name, origin: new URL(origin).origin, timeout, cookies: new Map(), log: [] });
  }
  async go({ method = 'GET', path, body }, vars = {}) {
    const fill = v => typeof v === 'string' ? v.replace(/\{(\w+)\}/g, (_, k) => { if (!(k in vars)) throw new Error(`missing {${k}}`); return vars[k]; })
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v;
    const url = new URL(fill(path), this.origin);
    if (url.origin !== this.origin) throw new Error(`refusing to leave ${this.origin}`);
    const res = await fetch(url, { method, redirect: 'manual', signal: AbortSignal.timeout(this.timeout),
      headers: { ...(body && { 'content-type': 'application/json' }), ...(this.cookies.size && { cookie: [...this.cookies].map(c => c.join('=')).join('; ') }) },
      body: body && JSON.stringify(fill(body)) });
    for (const c of res.headers.getSetCookie()) { const [k, ...v] = c.split(';')[0].split('='); this.cookies.set(k.trim(), v.join('=')); }
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    const seen = { who: this.name, at: new Date().toISOString(), method, path: url.pathname + url.search, status: res.status, text, json, ok: res.ok };
    this.log.push(seen);
    return seen;
  }
}
