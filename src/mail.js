// AgentMail. Alice and Bob each get a real inbox for one visit, so an app that emails a code can't stop them.
// The inboxes are thrown away afterwards, like their computers.
import { randomBytes } from 'node:crypto';
import { codeIn, linksIn, words } from './letters.js';

const OURS = /^nb-(alice|bob)-[0-9a-f]{8}@/;

export function makeMail({ url, pause = 2500, patience = 75_000 }) {
  let ready = false;
  async function call(method, path, body) {
    const r = await fetch(url + '/v0' + path, {
        method,
        headers: { ...(body && { 'content-type': 'application/json' }) },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      }),
      text = await r.text();
    if (!r.ok)
      throw Object.assign(
        new Error(`AgentMail ${method} ${path.replace(/[^/]*@[^/]*/, '(inbox)')}: ${r.status} ${text.slice(0, 160)}`),
        { status: r.status },
      );
    return text ? JSON.parse(text) : {};
  }
  const at = id => `/inboxes/${encodeURIComponent(id)}`,
    remove = id => call('DELETE', at(id)).catch(e => e.status !== 404 && Promise.reject(e));

  /** Two new inboxes for one visit to one app. */
  async function open(origin) {
    const tag = randomBytes(4).toString('hex'),
      boxes = {},
      close = async () => {
        for (const b of Object.values(boxes)) await remove(b.id).catch(e => console.error('mail:', e.message));
      };
    try {
      for (const who of ['alice', 'bob']) {
        const i = await call('POST', '/inboxes', { username: `nb-${who}-${tag}` });
        boxes[who] = { id: i.inbox_id, email: i.email ?? i.inbox_id, read: new Set() };
      }
    } catch (e) {
      await close();
      throw e;
    }

    return {
      address: who => boxes[who].email,
      /**
       * Waits for the next email with something in it we can use.
       * Returns { code, link }, or { none, elsewhere } when nothing came or its link leaves the app.
       */
      async next(who) {
        const box = boxes[who],
          until = Date.now() + patience;
        let elsewhere = null;
        for (;;) {
          // New apps often land in spam, and spam is left out unless you ask.
          const { messages = [] } = await call(
            'GET',
            `${at(box.id)}/messages?limit=10&include_spam=true&include_unauthenticated=true`,
          );
          for (const m of messages.filter(m => !box.read.has(m.message_id))) {
            box.read.add(m.message_id);
            const full = await call('GET', `${at(box.id)}/messages/${encodeURIComponent(m.message_id)}`),
              text = full.text || words(full.html),
              links = linksIn(full.html, full.text),
              code = codeIn(full.subject ?? m.subject, text),
              link = links.find(l => new URL(l).origin === origin) ?? null;
            if (code || link) return { code, link };
            elsewhere ??= links[0] ? new URL(links[0]).hostname : null;
          }
          if (Date.now() > until) return { none: true, elsewhere };
          await new Promise(r => setTimeout(r, pause));
        }
      },
      send: (from, to, subject, text) =>
        call('POST', `${at(boxes[from].id)}/messages/send`, { to: [boxes[to].email], subject, text }),
      close,
    };
  }

  /** Anything a crash left behind. Only ever touches inboxes with our kind of name. */
  async function sweep() {
    const { inboxes = [] } = await call('GET', '/inboxes?limit=100');
    for (const i of inboxes) if (OURS.test(i.email ?? i.inbox_id)) await remove(i.inbox_id);
    ready = true;
  }
  return {
    open,
    sweep,
    /** The key was good enough to look at the inboxes, so the desk may say he has some. */
    get ready() {
      return ready;
    },
  };
}
