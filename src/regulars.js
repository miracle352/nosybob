// Apps Bob comes back to every night. He compares tonight with last time and only speaks up when something changed.
import { randomUUID } from 'node:crypto'; import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { describe } from './memory.js'; import { verdict } from './runs.js';
const leaks = rs => [...new Set(rs.filter(r => r.verdict === 'leaked').map(r => describe(r).shape))];
// A night where he got lost says nothing either way, so it is never compared and never counts as a fix.
export function compare(before, now) { if (now.verdict === 'unfinished') return 'lost'; if (!before) return now.verdict === 'leaked' ? 'started' : 'fine';
  if (now.leaks.some(l => !before.leaks.includes(l))) return 'started'; if (before.leaks.length && !now.leaks.length) return 'fixed'; return now.leaks.length < before.leaks.length ? 'better' : now.leaks.length ? 'still' : 'fine'; }
export class Regulars {
  constructor({ file, runs, owns, report, most = 20 }) { Object.assign(this, { file, runs, owns, report, most, busy: null, all: [] }); try { this.all = JSON.parse(readFileSync(file)); } catch {} }
  save() { writeFileSync(this.file + '.tmp', JSON.stringify(this.all), { mode: 0o600 }); renameSync(this.file + '.tmp', this.file); }
  get = id => this.all.find(a => a.id === id);
  add({ origin, code, mine = false, name, about }) { let a = this.all.find(a => a.origin === origin); if (a) { Object.assign(a, { code, mine, gone: 0 }, name && { name, about }); } else { if (this.all.length >= this.most) throw Object.assign(new Error("Bob's nights are full. He can't take another app right now."), { status: 429 }); a = { id: randomUUID(), origin, code, mine, ...(name && { name, about }), since: new Date().toISOString(), nights: [], gone: 0 }; this.all.push(a); } this.save(); return a; }
  view = a => ({ id: a.id, origin: a.origin, practice: a.mine, name: a.name, about: a.about, since: a.since, issue: a.issue?.url, nights: a.nights.slice(-30).reverse() });
  round() { return this.busy ??= this.visit().finally(() => { this.busy = null; }); }
  async visit() { const out = [];
    for (const a of [...this.all]) try {
      if (!await this.owns(a.origin, a.code)) { if (++a.gone >= 2) this.all = this.all.filter(x => x !== a); this.save(); out.push({ origin: a.origin, news: 'the code is gone from the app' }); continue; }   // taking the file down is how an owner stops him
      a.gone = 0; const r = this.runs.add({ origin: a.origin, code: a.code, practice: a.mine, night: true });
      await new Promise(done => { this.runs.watch(r.id, e => e.type === 'end' && done()); });
      const now = { run: r.id, at: r.at, verdict: verdict(r.results), leaks: leaks(r.results), asked: r.events.filter(e => e.type === 'think').length, ...(verdict(r.results) === 'unfinished' && { why: r.events.findLast(e => e.type === 'end')?.why ?? r.results.find(x => x.verdict === 'unfinished')?.why }) }, before = a.nights.findLast(n => n.verdict !== 'unfinished'); now.news = compare(before, now); a.nights.push(now); a.nights = a.nights.slice(-90); this.save();
      if (a.mine && this.report) try { a.issue = await this.report(a, now, r) ?? null; this.save(); } catch (e) { console.error('GitHub:', e.message); }
      out.push({ origin: a.origin, verdict: now.verdict, news: now.news, issue: a.issue?.url });
    } catch (e) { console.error(a.origin, e.message); out.push({ origin: a.origin, news: e.message }); }
    return out; }
}
