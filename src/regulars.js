// The apps Bob comes back to. He compares each visit with the last one and only speaks up when something changed.
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { describe } from './memory.js';
import { verdict } from './runs.js';

const DAY = 864e5;

/** What changed since last time. A visit where he got lost says nothing either way, so it never counts as a fix. */
export function compare(before, now) {
  if (now.verdict === 'unfinished') return 'lost';
  if (!before) return now.verdict === 'leaked' ? 'started' : 'fine';
  if (now.leaks.some(l => !before.leaks.includes(l))) return 'started';
  if (before.leaks.length && !now.leaks.length) return 'fixed';
  return now.leaks.length < before.leaks.length ? 'better' : now.leaks.length ? 'still' : 'fine';
}

export class Regulars {
  constructor({ file, runs, owns, report, memory, onRound, most = 20 }) {
    Object.assign(this, {
      file,
      runs,
      owns,
      report,
      memory,
      onRound,
      most,
      busy: null,
      all: [],
      out: new Map(),
      going: new Map(),
      knocks: new Map(),
    });
    try {
      this.all = JSON.parse(readFileSync(file));
    } catch {}
  }
  save() {
    writeFileSync(this.file + '.tmp', JSON.stringify(this.all), { mode: 0o600 });
    renameSync(this.file + '.tmp', this.file);
  }
  get = id => this.all.find(a => a.id === id);
  knock = key => (/^[0-9a-f]{40}$/.test(key ?? '') ? this.all.find(a => a.knock === key) : undefined);

  /* mine: a practice app, shown to everybody.   owner: one of the owner's own apps, shown only at his desk.   neither: a visitor's app. */
  add({ origin, code, mine = false, owner = false, name, about, repo }) {
    let a = this.all.find(a => a.origin === origin);
    if (!a) {
      if (this.all.length >= this.most)
        throw Object.assign(new Error("Bob's nights are full. He can't take another app right now."), { status: 429 });
      this.all.push((a = { id: randomUUID(), origin, since: new Date().toISOString(), nights: [], allowed: [] }));
    }
    Object.assign(
      a,
      { code, gone: 0, mine: mine || !!a.mine, owner: owner || !!a.owner },
      name && { name },
      about && { about },
      repo && { repo },
    );
    a.allowed ??= [];
    a.knock ??= randomBytes(20).toString('hex');
    this.save();
    return a;
  }
  drop(id) {
    this.all = this.all.filter(a => a.id !== id);
    this.save();
  }

  /** "That's meant to be public." He still tries that door, but stops complaining about it. Only a person can say so. */
  allow(a, shape, on = true) {
    a.allowed = (a.allowed ?? []).filter(s => s !== shape);
    if (on) a.allowed.push(shape);
    const last = a.nights.findLast(n => n.verdict !== 'unfinished');
    if (last) {
      const all = [...new Set([...last.leaks, ...(last.allowed ?? [])])];
      last.allowed = all.filter(s => a.allowed.includes(s));
      last.leaks = all.filter(s => !a.allowed.includes(s));
      last.verdict = last.leaks.length ? 'leaked' : 'held';
    }
    this.save();
    return a;
  }

  // What anybody may see. Nothing here lets you visit the app or claim to own it.
  view = a => ({
    id: a.id,
    origin: a.origin,
    practice: !!a.mine,
    name: a.name,
    about: a.about,
    since: a.since,
    issue: a.issue?.url,
    nights: a.nights.slice(-30).reverse(),
  });
  // What the desk shows on top of that.
  desk(a, owner) {
    const good = a.nights.filter(n => n.verdict !== 'unfinished'),
      last = good.at(-1);
    let open = null;
    for (const n of [...good].reverse()) {
      if (n.verdict !== 'leaked') break;
      open = n.at;
    }
    return {
      ...this.view(a),
      title: this.title(a),
      busy: this.out.has(a.id),
      run: this.going.get(a.id) ?? null,
      days: open ? Math.floor((Date.now() - Date.parse(open)) / DAY) + 1 : 0,
      last: last?.run,
      issueOpen: !!a.issue && !a.issue.closed,
      // Its case file in Box: the folder for you, only that there is one for anybody else.
      box: owner ? (a.box ?? null) : !!a.box,
      allowed: a.allowed ?? [],
      found: last?.found ?? [],
      stack: last?.stack ?? null,
      ...(owner && { knock: a.knock, repo: a.repo }),
    };
  }
  title = a => a.name ?? new URL(a.origin).hostname;

  /** One visit to one app. Asked twice while he's there, he only goes once. */
  visit(a, why = 'night') {
    if (!this.out.has(a.id))
      this.out.set(
        a.id,
        this.go(a, why).finally(() => {
          this.out.delete(a.id);
          this.going.delete(a.id);
        }),
      );
    return this.out.get(a.id);
  }
  /** Your deploy script knocks. If he's already there he looks again afterwards, because that visit saw the old version. */
  knocked(a) {
    const k = this.knocks.get(a.id) ?? {};
    if (k.waiting) return;
    const there = this.out.get(a.id),
      mine = { busy: true, waiting: !!there };
    this.knocks.set(a.id, mine);
    const go = () => {
      mine.waiting = false;
      return this.visit(a, 'deploy');
    };
    (there ? there.then(go, go) : go())
      .catch(e => ({ news: e.message }))
      .then(last => {
        mine.busy = false;
        mine.last = last;
      });
  }
  async go(a, why) {
    // Taking the file down is how an owner stops him.
    if (!(await this.owns(a.origin, a.code))) {
      if (why === 'night' && (a.gone = (a.gone ?? 0) + 1) >= 2) this.all = this.all.filter(x => x !== a);
      this.save();
      return { origin: a.origin, name: this.title(a), news: 'the code is gone from the app' };
    }
    a.gone = 0;
    const r = this.runs.add({ origin: a.origin, code: a.code, practice: a.mine, regular: a.id, night: why });
    this.going.set(a.id, r.id);
    await new Promise(done => {
      this.runs.watch(r.id, e => e.type === 'end' && done());
    });
    const now = this.sum(a, r, why),
      before = a.nights.findLast(n => n.verdict !== 'unfinished');
    now.news = compare(before, now);
    a.nights.push(now);
    a.nights = a.nights.slice(-90);
    this.save();
    if ((a.mine || a.owner) && this.report)
      try {
        a.issue = (await this.report(a, now, r)) ?? null;
        this.save();
      } catch (e) {
        console.error('GitHub:', e.message);
      }
    if ((a.mine || a.owner) && this.memory)
      await this.memory.night(this.words(a, now)).catch(e => console.error('memory:', e.message));
    return { origin: a.origin, name: this.title(a), verdict: now.verdict, news: now.news, issue: a.issue?.url };
  }
  sum(a, r, why) {
    const bad = new Map(
        r.results
          .filter(x => x.verdict === 'leaked')
          .map(x => {
            const d = describe(x);
            return [d.shape, d];
          }),
      ),
      shapes = [...bad.keys()];
    const allowed = shapes.filter(s => (a.allowed ?? []).includes(s)),
      leaks = shapes.filter(s => !allowed.includes(s)),
      all = verdict(r.results),
      of = t => r.events.filter(e => e.type === t);
    // Everything he got into was meant to be open, and nothing else was left untested: that is a quiet night.
    const v = leaks.length
      ? 'leaked'
      : all === 'leaked'
        ? r.results.some(x => x.verdict === 'unfinished')
          ? 'unfinished'
          : 'held'
        : all;
    const fixes = of('fix'),
      stack = of('built').at(-1)?.stack;
    return {
      run: r.id,
      at: r.at,
      by: why,
      verdict: v,
      leaks,
      ...(allowed.length && { allowed }),
      asked: of('think').length,
      recalled: of('recall').length,
      ...(stack && { stack }),
      found: leaks.map(s => ({
        shape: s,
        kind: bad.get(s).kind,
        body: bad.get(s).body,
        fix: fixes.find(f => f.body === bad.get(s).body)?.fix,
      })),
      ...(v === 'unfinished' && { why: of('end').at(-1)?.why ?? r.results.find(x => x.verdict === 'unfinished')?.why }),
    };
  }
  // The visit in words, for his memory. No ids, and never what the note said.
  words(a, n) {
    const day = new Date(n.at).toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    const what = {
      started: 'A new leak.',
      still: 'The same leak as last time.',
      fixed: 'It was leaking before and now it is fixed.',
      better: 'Fewer leaks than last time.',
      fine: 'Nothing got through.',
      lost: `Not finished: ${n.why ?? 'got lost'}.`,
    }[n.news];
    return {
      run: n.run,
      app: a.id,
      name: this.title(a),
      at: n.at,
      verdict: n.verdict,
      news: n.news,
      open: !!a.mine,
      body: [
        `${this.title(a)}, ${day}.`,
        what,
        ...n.found.map(f => `${f.body} (${f.shape.replace(/^(in|out) /, '')})`),
        n.stack && `Built with ${n.stack}.`,
        n.recalled && `Knew the way in from earlier visits.`,
        n.asked && `Had to ask the AI for directions ${n.asked} times.`,
      ]
        .filter(Boolean)
        .join(' '),
    };
  }

  /** The nightly round: every app, one after the other. */
  round() {
    return (this.busy ??= this.everyone().finally(() => {
      this.busy = null;
    }));
  }
  async everyone() {
    const out = [];
    for (const a of [...this.all])
      try {
        out.push(await this.visit(a));
      } catch (e) {
        console.error(a.origin, e.message);
        out.push({ origin: a.origin, name: this.title(a), news: e.message });
      }
    await this.onRound?.(out)?.catch?.(e => console.error('note:', e.message));
    return out;
  }
}
