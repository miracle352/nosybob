// Bob's paperwork. Opens one issue when an app starts leaking, adds to it when it gets worse, closes it once he's been kept out.
import { describe } from './memory.js';
import { fixFor } from './fixes.js';
export function makeReporter({ url, repo, site = '' }) {
  const callOn = home => async (method, path, body) => {
    const r = await fetch(`${url}/repos/${home}${path}`, {
        method,
        headers: { accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'nosybob' },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      }),
      t = await r.text();
    if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${t.slice(0, 160)}`);
    return t ? JSON.parse(t) : {};
  };
  const list = (r, now) => {
    const bad = r.results.filter(x => x.verdict === 'leaked' && !(now.allowed ?? []).includes(describe(x).shape)),
      tips = [...new Set(bad.map(x => fixFor(describe(x).kind, r.events?.find(e => e.type === 'built')?.stack).fix))];
    return [
      `App: ${r.origin}`,
      '',
      ...bad.map(x => `- [ ] ${x.check}: ${x.why}`),
      '',
      '**What to change**',
      '',
      ...tips.map(t => `- ${t}`),
    ].join('\n');
  };
  return async (a, now, r) => {
    // Practice apps report here. Your own app only gets issues in a repo you named, because this one is public.
    const home = a.repo ?? (a.mine ? repo : null);
    if (!home) return a.issue;
    const call = callOn(home),
      open = a.issue && !a.issue.closed;
    if (now.verdict === 'leaked' && !open) {
      const i = await call('POST', '/issues', {
        title: `Bob can read Alice's private note${a.name ? ` in ${a.name}` : ''}`,
        body: `I made my own account, and I could still read a private note that Alice saved.\n\n${list(r, now)}\n\nI'll be back tomorrow night, and I'll close this myself once I can't get in.${site && `\n\n${site}`}`,
      });
      return { number: i.number, url: i.html_url };
    }
    if (open && now.news === 'started')
      await call('POST', `/issues/${a.issue.number}/comments`, { body: `There's a new way in tonight.\n\n${list(r, now)}` });
    if (open && now.verdict === 'held') {
      await call('POST', `/issues/${a.issue.number}/comments`, {
        body: now.allowed?.length
          ? "You told me the doors I got through are meant to be open, and I couldn't get in anywhere else. Closing this."
          : "I tried the same doors again and couldn't get in. Closing this. That only covers what I know how to try.",
      });
      await call('PATCH', `/issues/${a.issue.number}`, { state: 'closed', state_reason: 'completed' });
      return { ...a.issue, closed: true };
    }
    return a.issue;
  };
}
