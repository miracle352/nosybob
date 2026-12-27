import { send } from './hands.js';
const here = () => {
  const jar = {};
  return req => send(jar, req);
};
const fill = (v, vars) =>
  typeof v === 'string'
    ? v.replace(/\{(\w+)\}/g, (_, k) => {
        if (!(k in vars)) throw new Error(`missing {${k}}`);
        return vars[k];
      })
    : v && typeof v === 'object'
      ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, vars)]))
      : v;

// One person: a pair of hands (this process, or their own Sprite) and a record of everything the app sent them.
export class Person {
  constructor(name, origin, hands = here()) {
    Object.assign(this, { name, origin: new URL(origin).origin, hands, log: [] });
  }
  async go({ method = 'GET', path, body }, vars = {}, at) {
    const url = new URL(fill(path, vars), this.origin);
    if (url.origin !== this.origin) throw new Error(`refusing to leave ${this.origin}`);
    const r = await this.hands({ url: url.href, method, body: body && fill(body, vars), at });
    if (r.error) throw new Error(`${this.name} could not reach the app (${r.error})`);
    if (r.cut) throw new Error('page too big to read fully');
    let json = null;
    try {
      json = JSON.parse(r.text);
    } catch {}
    const seen = {
      who: this.name,
      at: new Date().toISOString(),
      method,
      path: url.pathname + url.search,
      status: r.status,
      text: r.text,
      late: r.late,
      json,
      ok: r.status >= 200 && r.status < 300,
    };
    this.log.push(seen);
    return seen;
  }
}
