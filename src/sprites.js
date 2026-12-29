// The few Sprites 2 calls we need. https://api.sprites.dev/openapi.json?version=2026-12-01
// The lines that say what went wrong, not the adverts around them.
export const cause = (err = '', out = '') => {
  const all = `${err}\n${out}`
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !/notice|complete log/i.test(l));
  const bad = all.filter(l => /error|denied|not found|unable|fail|E[A-Z]{4,}/i.test(l));
  return (bad.length ? bad.slice(0, 8) : all.slice(-6)).join('\n        ').slice(0, 1200);
};
export class Sprites {
  constructor({ token, base = 'https://api.sprites.dev' }) {
    if (!token) throw new Error('SPRITES_TOKEN is missing');
    Object.assign(this, { token, base });
  }
  async call(method, path, body, { raw, tries = 4, timeout = 180_000 } = {}) {
    for (let i = 1; ; i++) {
      const res = await fetch(this.base + '/v1/sprites' + path, {
        method,
        signal: AbortSignal.timeout(timeout),
        headers: {
          authorization: `Bearer ${this.token}`,
          'sprites-api-version': '2026-12-01',
          ...(body !== undefined && { 'content-type': raw ? 'application/octet-stream' : 'application/json' }),
        },
        body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      });
      const text = await res.text();
      // 429 means nothing happened yet, so it is the one answer that is always safe to try again.
      if (res.status === 429 && i < tries) {
        await new Promise(r => setTimeout(r, Math.min(30, Number(res.headers.get('retry-after')) || i) * 1000));
        continue;
      }
      const events = text
        .split('\n')
        .filter(Boolean)
        .map(l => {
          try {
            return JSON.parse(l);
          } catch {
            return { raw: l };
          }
        });
      const bad = !res.ok ? (events[0]?.error ?? text) : events.find(e => e.type === 'error')?.error;
      if (bad)
        throw Object.assign(
          new Error(`Fly said no to ${method} ${path.split('?')[0]}: ${bad.message ?? bad.code ?? bad} (${res.status})`),
          { status: res.status },
        );
      return events;
    }
  }
  at = (name, rest = '') => `/${encodeURIComponent(name)}${rest}`;
  create = name => this.call('POST', '', { name }); // a token limited by name may not choose anything else
  service = (name, id, process) => this.call('PUT', this.at(name, `/services/${id}`), { process, restart: 'always' });
  names = async prefix => {
    const r = (await this.call('GET', `?prefix=${encodeURIComponent(prefix)}`))[0];
    return (r?.sprites ?? r?.data ?? []).map(s => s.name).filter(n => n?.startsWith(prefix));
  };
  remove = name => this.call('DELETE', this.at(name));
  write = (name, path, data) =>
    this.call('PUT', this.at(name, `/fs/write?path=${encodeURIComponent(path)}&mkdirParents=true`), data, { raw: true });
  allowOnly = (name, domains) =>
    this.call('POST', this.at(name, '/policy/network'), {
      rules: [...new Set([].concat(domains))].map(domain => ({ action: 'allow', domain })),
    });
  checkpoint = (name, id) => this.call('POST', this.at(name, '/checkpoint'), { id });
  fork = (from, id, to) => this.call('POST', this.at(from, '/fork'), { id, new_sprite_name: to });
  async exec(name, argv, { timeout_ms = 60_000, env } = {}) {
    const done = (
      await this.call(
        'POST',
        this.at(name, '/exec'),
        { argv, env, stream: false, timeout_ms, max_output_bytes: 9_000_000 },
        { timeout: timeout_ms + 60_000 },
      )
    ).findLast(e => e.type === 'exec');
    if (!done || done.exit_status !== 0 || done.truncated)
      throw new Error(
        `command failed on ${name}: ${done ? cause(done.stderr, done.stdout) || (done.truncated ? 'output cut short' : `exit ${done.exit_status}`) : 'no result'}`,
      );
    return done.stdout;
  }
}
