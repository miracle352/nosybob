'use strict';
// A deliberately tiny "browser" for checking the benchmark apps:
// parses our own (well-formed) HTML, gives scripts a minimal DOM, runs inline <script>s in a vm,
// keeps a cookie jar + localStorage, and logs every HTTP request the page makes.
const vm = require('node:vm');

const VOID = new Set(['input', 'meta', 'br', 'link', 'img', 'hr']);
const decode = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&nbsp;/g, '\u00a0').replace(/&hellip;/g, '\u2026').replace(/&larr;/g, '\u2190')
  .replace(/&laquo;/g, '\u00ab').replace(/&middot;/g, '\u00b7').replace(/&amp;/g, '&');

class Text {
  constructor(t) { this.data = t; this.parent = null; }
  get textContent() { return this.data; }
}

class El {
  constructor(tag, attrs = {}, doc = null) {
    this.tagName = tag.toUpperCase();
    this.attrs = {};
    this.children = [];
    this.parent = null;
    this.listeners = {};
    this.style = {};
    this.ownerDocument = doc;
    this.hidden = false;
    this.checked = false;
    this._value = undefined;
    for (const [k, v] of Object.entries(attrs)) this.setAttribute(k, v);
  }
  setAttribute(k, v) {
    v = String(v);
    this.attrs[k] = v;
    if (k === 'hidden') this.hidden = true;
    if (k === 'checked') this.checked = true;
  }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; if (k === 'hidden') this.hidden = false; }
  get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = String(v); }
  get className() { return this.attrs.class || ''; } set className(v) { this.attrs.class = String(v); }
  get name() { return this.attrs.name || ''; } set name(v) { this.attrs.name = String(v); }
  get type() { return this.attrs.type || (this.tagName === 'BUTTON' ? 'submit' : this.tagName === 'INPUT' ? 'text' : ''); } set type(v) { this.attrs.type = String(v); }
  get href() { return this.attrs.href || ''; } set href(v) { this.attrs.href = String(v); }
  get target() { return this.attrs.target || ''; } set target(v) { this.attrs.target = String(v); }
  get rel() { return this.attrs.rel || ''; } set rel(v) { this.attrs.rel = String(v); }
  get value() {
    if (this._value !== undefined) return this._value;
    if (this.tagName === 'TEXTAREA') return this.textContent;
    if (this.tagName === 'SELECT') {
      const opts = this.querySelectorAll('option');
      const sel = opts.find((o) => 'selected' in o.attrs) || opts[0];
      return sel ? (sel.attrs.value ?? sel.textContent) : '';
    }
    return this.attrs.value || '';
  }
  set value(v) { this._value = String(v); }
  get textContent() { return this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children = []; if (v !== '' && v != null) this.appendChild(new Text(String(v))); }
  get innerHTML() { return this.textContent; }
  set innerHTML(v) {
    this.children = [];
    if (v) for (const n of parse(String(v), this.ownerDocument)) this.appendChild(n);
  }
  get childElementCount() { return this.children.filter((c) => c instanceof El).length; }
  get firstChild() { return this.children[0] || null; }
  appendChild(c) {
    if (typeof c === 'string' || typeof c === 'number') c = new Text(String(c));
    if (c.parent) c.parent.children.splice(c.parent.children.indexOf(c), 1);
    c.parent = this;
    this.children.push(c);
    return c;
  }
  append(...cs) { for (const c of cs) this.appendChild(c); }
  replaceChildren(...cs) { this.children = []; this.append(...cs); }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); }
  *descendants() { for (const c of this.children) if (c instanceof El) { yield c; yield* c.descendants(); } }
  matches(sel) {
    sel = sel.trim();
    const attr = sel.match(/^(\w*)\[(\w+)(?:="([^"]*)")?\]$/);
    if (attr) return (!attr[1] || this.tagName === attr[1].toUpperCase()) && attr[2] in this.attrs && (attr[3] === undefined || this.attrs[attr[2]] === attr[3]);
    if (sel.startsWith('#')) return this.id === sel.slice(1);
    if (sel.startsWith('.')) return this.className.split(/\s+/).includes(sel.slice(1));
    return this.tagName === sel.toUpperCase();
  }
  querySelectorAll(sel) { return [...this.descendants()].filter((e) => e.matches(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  closest(sel) { let e = this; while (e && e instanceof El) { if (e.matches(sel)) return e; e = e.parent; } return null; }
  reset() { for (const e of this.descendants()) { e._value = undefined; e.checked = 'checked' in e.attrs; } }
  get elements() { return [...this.descendants()].filter((e) => ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(e.tagName)); }
  get form() { return this.closest('form'); }
  isHiddenDeep() { let e = this; while (e instanceof El) { if (e.hidden) return true; e = e.parent; } return false; }
  visibleText() {
    if (this.hidden || ['SCRIPT', 'STYLE', 'TITLE'].includes(this.tagName)) return '';
    return this.children.map((c) => (c instanceof El ? c.visibleText() : c.data)).join(' ');
  }
  focus() {}
  click() { return this.ownerDocument.__browser.click(this); }
}

function parseAttrs(src) {
  const attrs = {};
  const re = /([^\s=\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m;
  while ((m = re.exec(src))) attrs[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  return attrs;
}

function parse(html, doc) {
  const root = new El('#root', {}, doc);
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|(<)/gi;
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined) { top.appendChild(new Text(decode(m[4]))); continue; }
    if (m[5]) { top.appendChild(new Text('<')); continue; }
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].tagName === tag.toUpperCase()) { stack.length = i; break; }
      continue;
    }
    const el = new El(tag, parseAttrs(m[3].replace(/\/\s*$/, '')), doc);
    top.appendChild(el);
    if (tag === 'script' || tag === 'style') {
      const end = html.toLowerCase().indexOf(`</${tag}>`, re.lastIndex);
      el.appendChild(new Text(html.slice(re.lastIndex, end)));
      re.lastIndex = end + tag.length + 3;
      continue;
    }
    if (!VOID.has(tag)) stack.push(el);
  }
  return root.children.slice();
}

function formEntries(form) {
  const out = [];
  for (const e of form.descendants()) {
    if (!e.name || !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName)) continue;
    if (e.tagName === 'INPUT' && ['checkbox', 'radio'].includes(e.type) && !e.checked) continue;
    if (e.tagName === 'INPUT' && ['submit', 'button'].includes(e.type)) continue;
    out.push([e.name, e.value]);
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Browser {
  constructor(base, label) {
    this.base = base;
    this.label = label;
    this.cookies = {};
    this.storage = {};
    this.log = [];
    this.inflight = 0;
    this.timers = 0;
    this.url = new URL('/', base);
    this.doc = null;
    this.dialogs = [];
    this.errors = [];
    this.pendingNav = null;
  }

  cookieHeader() { return Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; '); }
  storeCookies(res) {
    for (const sc of res.headers.getSetCookie()) {
      const [kv, ...rest] = sc.split(';');
      const i = kv.indexOf('=');
      const k = kv.slice(0, i).trim(); const v = kv.slice(i + 1).trim();
      if (/max-age=0/i.test(rest.join(';')) || v === '') delete this.cookies[k]; else this.cookies[k] = v;
    }
  }

  async http(method, url, { headers = {}, body, kind } = {}) {
    const u = new URL(url, this.url);
    const h = { ...headers };
    const ck = this.cookieHeader();
    if (ck && u.origin === new URL(this.base).origin) h.cookie = ck;
    const res = await fetch(u, { method, headers: h, body, redirect: 'manual' });
    this.storeCookies(res);
    const text = await res.text();
    const entry = { who: this.label, kind, method, path: u.pathname + u.search, headers: h, body, status: res.status, type: res.headers.get('content-type') || '', location: res.headers.get('location'), text };
    this.log.push(entry);
    return entry;
  }

  // full navigation: follows redirects, loads the HTML into a DOM and runs its scripts
  async goto(url, { method = 'GET', body, headers = {} } = {}) {
    let entry = await this.http(method, url, { body, headers, kind: 'nav' });
    let hops = 0;
    while (entry.status >= 300 && entry.status < 400 && entry.location && hops++ < 6) {
      this.url = new URL(entry.location, new URL(entry.path, this.base));
      entry = await this.http('GET', this.url.href, { kind: 'nav' });
    }
    this.url = new URL(entry.path, this.base);
    this.page = entry;
    if (/text\/html/.test(entry.type)) this.load(entry.text);
    else this.doc = null;
    await this.idle();
    return entry;
  }

  load(html) {
    const browser = this;
    const doc = new El('#document', {}, null);
    doc.ownerDocument = doc;
    doc.__browser = this;
    for (const n of parse(html, doc)) doc.appendChild(n);
    doc.getElementById = (id) => [...doc.descendants()].find((e) => e.id === id) || null;
    doc.createElement = (t) => new El(t, {}, doc);
    doc.createTextNode = (t) => new Text(t);
    Object.defineProperty(doc, 'body', { get: () => doc.querySelector('body') });
    this.doc = doc;
    const winListeners = {};
    const location = {
      get href() { return browser.url.href; },
      set href(v) { browser.pendingNav = new URL(v, browser.url).href; },
      get origin() { return browser.url.origin; },
      get pathname() { return browser.url.pathname; },
      get search() { return browser.url.search; },
      get hash() { return browser.url.hash; },
      set hash(v) {
        const old = browser.url.hash;
        browser.url.hash = v;
        if (browser.url.hash !== old) { browser.timers++; setTimeout(() => { browser.timers--; for (const fn of winListeners.hashchange || []) browser.guard(fn)(); }, 0); }
      },
      assign(v) { this.href = v; },
      reload() { browser.pendingNav = browser.url.href; },
    };
    const localStorage = {
      getItem: (k) => (k in browser.storage ? browser.storage[k] : null),
      setItem: (k, v) => { browser.storage[k] = String(v); },
      removeItem: (k) => { delete browser.storage[k]; },
      clear: () => { browser.storage = {}; },
    };
    const pageFetch = async (input, init = {}) => {
      browser.inflight++;
      try {
        const headers = { ...(init.headers || {}) };
        const e = await browser.http(init.method || 'GET', String(input), { headers, body: init.body, kind: 'fetch' });
        return {
          ok: e.status >= 200 && e.status < 300,
          status: e.status,
          headers: { get: (n) => (n.toLowerCase() === 'content-type' ? e.type : null) },
          json: async () => JSON.parse(e.text),
          text: async () => e.text,
        };
      } finally {
        browser.inflight--;
      }
    };
    class FormData {
      constructor(form) { this.entries = form ? formEntries(form) : []; }
      get(k) { const f = this.entries.find((e) => e[0] === k); return f ? f[1] : null; }
      getAll(k) { return this.entries.filter((e) => e[0] === k).map((e) => e[1]); }
      has(k) { return this.entries.some((e) => e[0] === k); }
      append(k, v) { this.entries.push([k, String(v)]); }
    }
    const sandbox = {
      document: doc,
      location,
      localStorage,
      fetch: pageFetch,
      FormData,
      URL, URLSearchParams,
      console: { log() {}, error: (...a) => browser.errors.push(a.join(' ')), warn() {} },
      setTimeout: (fn, ms) => { browser.timers++; return setTimeout(() => { browser.timers--; browser.guard(fn)(); }, Math.min(ms || 0, 50)); },
      clearTimeout,
      alert: (m) => browser.dialogs.push(['alert', m]),
      confirm: (m) => { browser.dialogs.push(['confirm', m]); return true; },
      addEventListener: (t, fn) => { (winListeners[t] = winListeners[t] || []).push(fn); },
      removeEventListener() {},
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    this.ctx = vm.createContext(sandbox);
    for (const s of doc.querySelectorAll('script')) {
      if (s.attrs.src) { this.errors.push('external script ' + s.attrs.src); continue; }
      try {
        new vm.Script(s.textContent, { filename: this.url.pathname + '#inline' }).runInContext(this.ctx);
      } catch (err) {
        this.errors.push(`script error on ${this.url.pathname}: ${err && err.stack}`);
      }
    }
  }

  guard(fn) {
    return (...a) => {
      try {
        const r = fn(...a);
        if (r && typeof r.then === 'function') r.then(null, (e) => this.errors.push('async: ' + (e && e.stack || e)));
      } catch (e) { this.errors.push('handler: ' + (e && e.stack || e)); }
    };
  }

  async idle() {
    let quiet = 0;
    for (let i = 0; i < 400 && quiet < 3; i++) {
      await sleep(15);
      if (this.pendingNav) { const to = this.pendingNav; this.pendingNav = null; await this.goto(to); return; }
      quiet = this.inflight === 0 && this.timers === 0 ? quiet + 1 : 0;
    }
  }

  find(sel) {
    const e = this.doc && this.doc.querySelector(sel);
    if (!e) throw new Error(`${this.label}: no element ${sel} on ${this.url.pathname}${this.url.hash}`);
    return e;
  }

  visibleForm(pred) {
    const forms = this.doc.querySelectorAll('form').filter((f) => !f.isHiddenDeep() && (!pred || pred(f)));
    if (!forms.length) throw new Error(`${this.label}: no visible form on ${this.url.href}`);
    return forms[0];
  }

  fill(form, values) {
    for (const [name, value] of Object.entries(values)) {
      const field = form.descendants ? [...form.descendants()].find((e) => e.name === name && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.tagName)) : null;
      if (!field) throw new Error(`${this.label}: form has no field ${name}`);
      field.value = value;
    }
  }

  // submit like a user pressing the form's button: JS handler if any, otherwise a native POST/GET
  async submit(form) {
    const ev = { type: 'submit', target: form, currentTarget: form, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    for (const fn of form.listeners.submit || []) this.guard(fn)(ev);
    if (!ev.defaultPrevented) {
      const action = new URL(form.getAttribute('action') || this.url.pathname, this.url).href;
      const method = (form.getAttribute('method') || 'GET').toUpperCase();
      const params = new URLSearchParams(formEntries(form)).toString();
      if (method === 'POST') await this.goto(action, { method: 'POST', body: params, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
      else await this.goto(action.split('?')[0] + '?' + params);
    } else {
      await this.idle();
    }
  }

  async click(el) {
    const ev = { type: 'click', target: el, currentTarget: el, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    for (const fn of el.listeners.click || []) this.guard(fn)(ev);
    if (typeof el.onclick === 'function') this.guard(el.onclick)(ev);
    if (!ev.defaultPrevented) {
      if (el.tagName === 'A' && el.getAttribute('href')) {
        const href = el.getAttribute('href');
        if (href.startsWith('#')) { this.ctx.location.hash = href; await this.idle(); return; }
        if (el.target !== '_blank') { await this.goto(new URL(href, this.url).href); return; }
      }
      if (el.tagName === 'BUTTON' && el.type === 'submit' && el.form) { await this.submit(el.form); return; }
    }
    await this.idle();
  }

  async clickLink(text) {
    const a = this.doc.querySelectorAll('a').find((x) => !x.isHiddenDeep() && x.textContent.trim().includes(text));
    if (!a) throw new Error(`${this.label}: no link "${text}" on ${this.url.href}`);
    return this.click(a);
  }

  async setHash(h) { this.ctx.location.hash = h; await this.idle(); }

  text() { return this.doc ? this.doc.visibleText().replace(/\s+/g, ' ') : this.page.text; }

  links() {
    if (!this.doc) return [];
    return this.doc.querySelectorAll('a').map((a) => a.getAttribute('href')).filter(Boolean);
  }
}

module.exports = { Browser, parse, El };
