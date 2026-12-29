// Runs on Alice's or Bob's own computer: a real browser, plus a record of everything the app sent to it.
import { chromium } from 'playwright-core';
import { stackIn } from './stack.js';
const MAX = 2_000_000,
  SAME = ['authorization', 'apikey', 'x-api-key', 'x-csrf-token', 'x-xsrf-token', 'x-auth-token', 'x-access-token'];
export class Eyes {
  constructor({ origin, chrome = process.env.CHROME }) {
    Object.assign(this, { origin: new URL(origin).origin, chrome, people: new Map() });
  }
  async person(who) {
    if (this.people.has(who)) return this.people.get(who);
    this.browser ??= await chromium.launch({
      handleSIGTERM: false,
      executablePath: this.chrome || undefined,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    const context = await this.browser.newContext({ viewport: { width: 800, height: 600 } }),
      page = await context.newPage(),
      p = { context, page, calls: [], pending: new Set() };
    page.setDefaultTimeout(8000);
    page.on('dialog', d => d.accept().catch(() => {}));
    context.on('response', res => {
      const t = (async () => {
        const q = res.request(),
          marks = async (text = '') => {
            p.stack ??= stackIn(
              `${q.url()}\n${Object.entries(await res.allHeaders().catch(() => ({})))
                .map(h => h.join(': '))
                .join('\n')}\n${text}`,
            );
          };
        if (!['xhr', 'fetch', 'document'].includes(q.resourceType())) return marks();
        let body = '';
        try {
          body = (await res.body()).toString().slice(0, MAX);
        } catch {}
        await marks(body);
        p.calls.push({
          method: q.method(),
          url: q.url(),
          headers: await q.allHeaders().catch(() => ({})),
          data: q.postData(),
          status: res.status(),
          body,
          kind: q.resourceType(),
        });
      })();
      p.pending.add(t);
      t.finally(() => p.pending.delete(t));
    });
    this.people.set(who, p);
    return p;
  }
  async settle(p) {
    await p.page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    await p.page.waitForTimeout(150);
    await Promise.allSettled([...p.pending]);
  }
  async do({ who, op, n, value, url, word, call }) {
    const p = await this.person(who),
      at = `[data-nb="${n}"]`;
    if (op === 'open') {
      const u = new URL(url ?? '/', this.origin);
      if (u.origin !== this.origin) throw new Error(`refusing to leave ${this.origin}`);
      const go = { waitUntil: 'domcontentloaded', timeout: 20_000 },
        r = (await p.page.goto(u.href, go)) ?? (await p.page.reload(go));
      /* a change after # alone loads nothing */ await this.settle(p);
      return { status: r?.status() ?? 0, ...(await this.look(p)) };
    }
    if (op === 'look') return this.look(p);
    if (op === 'fill') {
      await p.page.fill(at, value);
      return {};
    }
    if (op === 'tick') {
      await p.page.check(at, { force: true });
      return {};
    }
    if (op === 'click') {
      await p.page.click(at);
      await this.settle(p);
      return this.look(p);
    }
    if (op === 'reload') {
      await p.page.reload({ waitUntil: 'domcontentloaded' });
      await this.settle(p);
      return this.look(p);
    }
    if (op === 'built') return { stack: p.stack ?? null };
    // Where has this word shown up for this person? Only what the app sent, not what they typed.
    if (op === 'where')
      return {
        shown: (await this.text(p)).includes(word),
        url: p.page.url(),
        calls: p.calls
          .filter(c => c.body.includes(word))
          .map(({ method, url, data, status, kind }) => ({
            method,
            url,
            data,
            status,
            kind,
            sent: (data ?? '').includes(word) || url.includes(word),
          })),
      };
    // A small picture of what this person is looking at, and where the word is on it.
    if (op === 'shot') {
      const box = word
        ? await p.page
            .evaluate(w => {
              const hit = b => {
                const r = 6;
                return { x: b.x - r, y: b.y - r, w: b.width + 2 * r, h: b.height + 2 * r };
              };
              for (const e of document.querySelectorAll('input:not([type=password]),textarea'))
                if (e.value.includes(w)) {
                  e.scrollIntoView({ block: 'nearest' });
                  return hit(e.getBoundingClientRect());
                }
              const t = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
              let last;
              while (t.nextNode()) if (t.currentNode.data.includes(w)) last = t.currentNode;
              if (!last) return null;
              last.parentElement.scrollIntoView({ block: 'nearest' });
              const r = document.createRange();
              r.selectNodeContents(last);
              return hit(r.getBoundingClientRect());
            }, word)
            .catch(() => null)
        : null;
      return {
        url: p.page.url(),
        box,
        jpg: (await p.page.screenshot({ type: 'jpeg', quality: 62, timeout: 6000 })).toString('base64'),
      };
    }
    // Make someone else's request again, but signed in as this person.
    if (op === 'again') {
      const u = new URL(call.url),
        mine =
          p.calls.findLast(c => new URL(c.url).origin === u.origin && c.headers.authorization) ??
          p.calls.findLast(c => new URL(c.url).origin === u.origin);
      const headers = Object.fromEntries(Object.entries(mine?.headers ?? {}).filter(([k]) => SAME.includes(k)));
      const r = await p.context.request.fetch(call.url, {
        method: call.method,
        headers: {
          ...headers,
          ...(call.data && {
            'content-type': call.data.trim().startsWith('{') ? 'application/json' : 'application/x-www-form-urlencoded',
          }),
        },
        data: call.data ?? undefined,
        maxRedirects: 0,
        timeout: 10_000,
      });
      return { status: r.status(), body: (await r.text()).slice(0, MAX) };
    }
    throw new Error(`unknown op ${op}`);
  }
  text = p =>
    p.page
      .evaluate(
        () =>
          document.documentElement.innerText +
          ' ' +
          [...document.querySelectorAll('input:not([type=password]),textarea')].map(e => e.value).join(' '),
      )
      .catch(() => '');
  async look(p) {
    const see = () =>
      p.page.evaluate(() => {
        const out = [];
        let n = 0;
        const tidy = s => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
        for (const e of document.querySelectorAll('input,textarea,select,button,a[href],[role=button],[contenteditable=true]')) {
          e.removeAttribute('data-nb');
          const b = e.getBoundingClientRect(),
            s = getComputedStyle(e);
          if (!b.width || !b.height || s.visibility === 'hidden' || e.disabled || e.type === 'hidden') continue;
          const tag = e.tagName.toLowerCase(),
            kind =
              tag === 'a'
                ? 'link'
                : tag === 'button' || e.role === 'button' || ['submit', 'button', 'image'].includes(e.type)
                  ? 'button'
                  : ['checkbox', 'radio'].includes(e.type)
                    ? 'tick'
                    : tag === 'select'
                      ? 'select'
                      : 'box';
          e.setAttribute('data-nb', ++n);
          out.push({
            n,
            kind,
            type: tag === 'textarea' || e.isContentEditable ? 'long' : kind === 'box' ? e.type : undefined,
            label: tidy(
              [
                e.labels?.[0]?.innerText,
                e.getAttribute('aria-label'),
                e.placeholder,
                kind === 'box' ? '' : e.innerText || e.value,
                e.title,
                e.name,
              ].find(x => x?.trim()),
            ),
            required: e.required || undefined,
            one: (kind === 'box' && e.maxLength === 1) || undefined,
            otp: e.autocomplete === 'one-time-code' || undefined,
            away: (tag === 'a' && e.origin !== location.origin) || undefined,
            href: (tag === 'a' && e.origin === location.origin && e.href) || undefined,
          });
          if (n >= 80) break;
        }
        // Does this page say it has just sent an email?
        const post =
          /(check|open) your (e-?mail|inbox)|\b(sent|e-?mailed|mailed)\b.{0,40}\b(code|link|e-?mail)\b|(enter|type).{0,24}\bcode\b|(verify|confirm) your e-?mail/i.test(
            document.body.innerText,
          );
        return { url: location.href, title: tidy(document.title), items: out, ...(post && { post }) };
      });
    try {
      return await see();
    } catch {
      await p.page.waitForTimeout(400);
      return see();
    }
  }
  close = () => this.browser?.close();
}
