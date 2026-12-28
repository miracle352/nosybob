// One run at a time, a short queue, limits, and everything kept on disk so a run can be watched again.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const day = () => new Date().toISOString().slice(0, 10);
export class Runs {
  constructor({ dir, start, after, perPerson = 3, perDay = 60, line = 5 }) {
    mkdirSync(dir, { recursive: true });
    Object.assign(this, {
      dir,
      start,
      after,
      perPerson,
      perDay,
      line,
      waiting: [],
      now: null,
      watchers: new Map(),
      all: new Map(),
      used: new Map(),
      day: day(),
    });
    for (const f of readdirSync(dir).filter(f => /^[0-9a-f-]{36}\.json$/.test(f)))
      try {
        const r = JSON.parse(readFileSync(join(dir, f)));
        if (r.state !== 'done') {
          r.state = 'stopped';
          this.save(r);
        }
        this.all.set(r.id, r);
      } catch {}
    this.tidy();
  }
  save(r) {
    const f = join(this.dir, `${r.id}.json`);
    writeFileSync(f + '.tmp', JSON.stringify(r));
    renameSync(f + '.tmp', f);
  }
  today = () => [...this.all.values()].filter(r => (!r.night || r.night === 'guest') && r.at.startsWith(day())).length;
  /** Live runs cost real computers, so visitors get a few a day. Throws when there are none left. */
  allow(who) {
    if (this.day !== day()) {
      this.day = day();
      this.used.clear();
    }
    const no = m => {
      throw Object.assign(new Error(m), { status: 429 });
    };
    if (this.waiting.length >= this.line) no('The queue is full. Try again in a few minutes.');
    if (this.today() >= this.perDay) no('That is all the live runs for today. You can still watch a saved one.');
    if ((this.used.get(who) ?? 0) >= this.perPerson) no(`You have used your ${this.perPerson} live runs for today.`);
    this.used.set(who, (this.used.get(who) ?? 0) + 1);
  }
  add({ origin, code, practice, who, night, regular }) {
    if (!night) this.allow(who);
    const r = {
      id: randomUUID(),
      at: new Date().toISOString(),
      origin,
      practice: !!practice,
      ...(night && { night }),
      ...(regular && { regular }),
      state: 'waiting',
      events: [],
      results: [],
    };
    this.all.set(r.id, r);
    this.save(r);
    this.waiting.push({ r, code });
    this.next();
    return r;
  }
  shot(id, n) {
    const f = join(this.dir, id, `${n}.jpg`);
    return this.all.has(id) && /^\d{1,3}$/.test(n) && existsSync(f) ? readFileSync(f) : null;
  }
  // Pictures of other people's apps are deleted after a day. Words like "what was checked" stay.
  tidy() {
    for (const r of this.all.values())
      if (!r.practice && Date.now() - Date.parse(r.at) > 864e5) rmSync(join(this.dir, r.id), { recursive: true, force: true });
  }
  tell(r, e) {
    if (e.jpg) {
      const { jpg, ...rest } = e,
        b = Buffer.from(jpg, 'base64');
      r.shots = (r.shots ?? 0) + 1;
      if (r.shots > 60 || b.length > 400_000 || b[0] !== 0xff) return;
      mkdirSync(join(this.dir, r.id), { recursive: true });
      writeFileSync(join(this.dir, r.id, `${r.shots}.jpg`), b);
      e = { ...rest, shot: r.shots };
    }
    const x = { t: Date.now() - (r.began ?? Date.now()), ...e };
    r.events.push(x);
    if (e.type === 'result') r.results.push({ check: e.check, verdict: e.verdict, why: e.why });
    for (const w of this.watchers.get(r.id) ?? []) w(x);
  }
  async next() {
    if (this.now || !this.waiting.length) return;
    this.tidy();
    const { r, code } = this.waiting.shift();
    this.now = r;
    r.state = 'running';
    r.began = Date.now();
    this.tell(r, { type: 'start' });
    try {
      await this.start({ origin: r.origin, code, run: r, tell: e => this.tell(r, e) });
      await this.after?.(r, e => this.tell(r, e)).catch(e => console.error(r.id, e.message));
      r.state = 'done';
      this.tell(r, { type: 'end', verdict: verdict(r.results) });
    } catch (e) {
      console.error(r.id, e.message);
      r.state = 'stopped';
      this.tell(r, {
        type: 'end',
        verdict: 'unfinished',
        why: /owner code/.test(e.message)
          ? 'We could not find your code on that app.'
          : e.status === 402
            ? 'Fly had no free computer for Bob. Try again in a few minutes.'
            : 'Something broke on our side.',
      });
    }
    this.save(r);
    this.watchers.delete(r.id);
    this.now = null;
    this.next();
  }
  late(r, e) {
    r.events.push({ t: r.events.at(-1)?.t ?? 0, ...e });
    this.save(r);
  } // something that happened after the run ended
  watch(id, fn) {
    const r = this.all.get(id);
    if (!r) return null;
    r.events.forEach(fn);
    if (['done', 'stopped'].includes(r.state)) return () => {};
    const s = this.watchers.get(id) ?? new Set();
    this.watchers.set(id, s.add(fn));
    return () => s.delete(fn);
  }
  best = () =>
    [...this.all.values()]
      .filter(r => r.practice && r.state === 'done' && verdict(r.results) === 'leaked')
      .sort((a, b) => !!b.shots - !!a.shots || b.at.localeCompare(a.at))[0];
}
// Never says "safe". Held only means these two people didn't get in this time.
export const verdict = rs =>
  rs.some(r => r.verdict === 'leaked')
    ? 'leaked'
    : !rs.length || rs.some(r => r.verdict === 'unfinished')
      ? 'unfinished'
      : 'held';
