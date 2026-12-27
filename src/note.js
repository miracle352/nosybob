// The note Bob leaves on your desk after his rounds.
// Code collects the facts. The AI may put them in his words, and code reads it again before you do.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

const list = names => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** Everything a note is allowed to be about, worst first. */
export function facts(regulars, apps) {
  const order = ['started', 'still', 'better', 'lost', 'fixed', 'fine'];
  return apps
    .filter(a => a.nights.length)
    .map(a => {
      const d = regulars.desk(a),
        n = a.nights.at(-1);
      return {
        app: d.title,
        result: n.verdict,
        news: n.news,
        days_open: d.days,
        ...(n.found?.length && { what: n.found.map(f => f.body), fix: n.found[0].fix }),
        ...(n.why && { why: n.why }),
        ...(n.stack && { built_with: n.stack }),
        asked_ai: n.asked ?? 0,
        remembered: n.recalled ?? 0,
        issue: d.issueOpen ? 'open' : 'none',
      };
    })
    .sort((a, b) => order.indexOf(a.news) - order.indexOf(b.news));
}

/** The note without any AI. Always true, a little stiff. */
export function plainNote(f) {
  if (!f.length) return "I haven't been anywhere yet. Give me an app and I'll go and have a look.";
  const by = (...news) => f.filter(x => news.includes(x.news)).map(x => x.app),
    said = [];
  const fresh = by('started'),
    old = by('still', 'better'),
    shut = by('fixed'),
    quiet = by('fine'),
    lost = by('lost');
  if (fresh.length) said.push(`I got into ${list(fresh)}, and that's new.`);
  if (old.length) said.push(`${list(old)} ${old.length > 1 ? 'are' : 'is'} still open.`);
  if (shut.length)
    said.push(`${list(shut)} ${shut.length > 1 ? 'are' : 'is'} fixed. I tried the same doors and they're shut now.`);
  if (quiet.length) said.push(`I couldn't get into ${list(quiet)}.`);
  if (lost.length) said.push(`I got lost in ${list(lost)}, so don't count that as a pass.`);
  const first = f.find(x => x.result === 'leaked');
  if (first?.fix) said.push(`Start with ${first.app}. ${first.fix}`);
  return said.join(' ');
}

/** Is what the AI wrote still what happened? If not, you get the plain one. */
export function holds(text, f) {
  if (typeof text !== 'string' || text.length < 20 || text.length > 900) return false;
  if (/\b(safe|secure|secured|protected|guarantee\w*|bulletproof)\b/i.test(text)) return false; // he never promises that
  if (f.some(x => ['leaked', 'unfinished'].includes(x.result) && !text.includes(x.app))) return false; // he can't leave bad news out
  const real = new Set(JSON.stringify(f).match(/\d+/g) ?? []);
  if ((text.match(/\d+/g) ?? []).some(n => !real.has(n) && +n > f.length)) return false; // no made-up numbers
  // A sentence about an app that held can't say he got in.
  for (const s of text.split(/(?<=[.!?])\s+/))
    for (const x of f)
      if (
        x.result === 'held' &&
        s.includes(x.app) &&
        !f.some(y => y.result === 'leaked' && s.includes(y.app)) &&
        /\b(I got in|leak(s|ing)|wide open|still open)\b/i.test(s)
      )
        return false;
  return true;
}

export class Notes {
  constructor({ file, regulars, write }) {
    Object.assign(this, { file, regulars, write, last: {} });
    try {
      this.last = JSON.parse(readFileSync(file));
    } catch {}
  }
  /** `everyone` is what a visitor sees: practice apps only. `owner` covers the owner's own apps too. */
  async leave() {
    const all = this.regulars.all,
      mine = all.filter(a => a.mine),
      own = all.filter(a => a.mine || a.owner);
    this.last = { everyone: await this.note(mine), owner: own.length > mine.length ? await this.note(own, true) : undefined };
    writeFileSync(this.file + '.tmp', JSON.stringify(this.last));
    renameSync(this.file + '.tmp', this.file);
  }
  async note(apps, forOwner = false) {
    const f = facts(this.regulars, apps);
    let text = plainNote(f),
      by = 'code';
    if (this.write && f.length)
      try {
        const t = (await this.write(f, forOwner)).trim();
        if (holds(t, f)) {
          text = t;
          by = 'bob';
        } else console.error('note: the AI strayed from the facts, using the plain one');
      } catch (e) {
        console.error('note:', e.message);
      }
    return { at: new Date().toISOString(), text, by };
  }
  for(owner) {
    const n = (owner && this.last.owner) || this.last.everyone;
    if (n) return n;
    const apps = this.regulars.all.filter(a => a.mine || (owner && a.owner));
    return { at: null, text: plainNote(facts(this.regulars, apps)), by: 'code' };
  }
}
