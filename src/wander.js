// Finding the way around an app nobody described to us. Plain rules first; the brain is only asked when they run out.
const RX = { join: /\b(sign ?up|register|create (an |your )?account|join|get started|new here)\b/i, login: /\b(log ?in|sign ?in)\b/i, go: /\b(sign ?up|register|create|join|continue|next|submit|get started)\b/i,
  add: /(\b(new|add|create|write|compose|start)\b|^\+$)/i, save: /\b(save|add|create|post|submit|publish|send|done|keep)\b/i, search: /\b(search|filter|find|ask)\b/i, never: /\b(delete|remove|pay|buy|checkout|upgrade|subscribe|log ?out|sign ?out|unsubscribe|cancel|invite)\b/i };
const hide = s => s.replace(/\w+-[0-9a-f]{6,}/g, '(private)');
const usable = v => v.items.filter(i => !i.away && !RX.never.test(i.label));
const has = (v, t) => usable(v).filter(i => i.type === t);
const pick = (v, ...rx) => { for (const r of rx) { const i = usable(v).find(i => ['button', 'link'].includes(i.kind) && r.test(i.label)); if (i) return i; } };

export class Person2 {
  constructor(name, who, send, brain, tell = () => {}) { Object.assign(this, { name, who, send, brain, tell, asked: 0, steps: [] }); }
  step(s) { this.steps.push(s); this.tell({ type: 'step', who: this.who, text: hide(s) }); }
  do = (op, more = {}) => this.send({ who: this.who, op, ...more });
  async click(i) { this.step(`click "${i.label}"`); return this.do('click', { n: i.n }); }
  async think(goal, view, ways) {
    if (!this.brain || this.asked >= 8) return null;
    this.asked++; this.tell({ type: 'think', who: this.who, text: goal }); const a = await this.brain({ goal, view: { title: view.title, items: usable(view).map(i => ({ ...i, label: hide(i.label) })) }, done: this.steps.slice(-6).map(hide), ways }).catch(() => null);
    return a && usable(view).some(i => i.n === a.n) && ['click', 'fill'].includes(a.do) && (a.do === 'click' || a.with in ways) ? a : null;
  }
  async act(a, view, ways) { const i = view.items.find(i => i.n === a.n); if (a.do === 'click') return this.click(i); this.step(`fill "${i.label}" with ${a.with}`); await this.do('fill', { n: a.n, value: ways[a.with] }); return this.do('look'); }

  async join({ email, password }) {
    const ways = { email, password, name: this.name }; let v = await this.do('open', { url: '/' }), sent = 0;
    for (let i = 0; i < 12; i++) {
      const pw = has(v, 'password');
      if (sent && !pw.length) return true;
      const signin = pw.length === 1 && pick(v, RX.join) && !usable(v).some(i => i.kind === 'button' && RX.join.test(i.label));
      if (pw.length && !signin && sent < 2) {
        for (const b of usable(v).filter(i => i.kind === 'box' && !RX.search.test(i.label))) await this.do('fill', { n: b.n, value: b.type === 'password' ? password : b.type === 'email' || /mail/i.test(b.label) ? email : /user|handle/i.test(b.label) ? email.split('@')[0].replace(/\W/g, '').slice(0, 20) : b.type === 'number' ? '30' : b.type === 'date' ? '1996-05-14' : this.name });
        for (const t of usable(v).filter(i => i.kind === 'tick' && (i.required || /agree|terms|accept/i.test(i.label)))) await this.do('tick', { n: t.n });
        const b = usable(v).find(i => i.kind === 'button' && RX.go.test(i.label)) ?? usable(v).filter(i => i.kind === 'button').at(-1);
        if (b) { sent++; v = await this.click(b); continue; }
      }
      const next = !pw.length || signin ? pick(v, RX.join, ...(i ? [] : [RX.login])) : null;
      if (next && this.steps.filter(s => s === `click "${next.label}"`).length < 2) { v = await this.click(next); continue; }
      const a = await this.think('Create a new account', v, ways); if (!a) return false;
      if (a.do === 'click' && pw.length) sent++;
      v = await this.act(a, v, ways);
    }
    return false;
  }
  async write(word) {
    const text = `private note ${word}`, ways = { note: text }; let v = await this.do('look'), typed = false;
    for (let i = 0; i < 12; i++) {
      const boxes = usable(v).filter(i => i.kind === 'box' && ['long', 'text', undefined].includes(i.type) && !RX.search.test(i.label)), long = boxes.filter(b => b.type === 'long');
      if (boxes.length && !typed) { for (const b of boxes) await this.do('fill', { n: b.n, value: (long[0] ?? boxes[0]) === b ? text : 'my note' }); typed = true; const btns = usable(v).filter(i => i.kind === 'button'), b = pick({ items: btns }, RX.save) ?? (btns.length === 1 ? btns[0] : undefined);   /* a form with one button: that's the one */ if (b) { v = await this.click(b); if (await this.kept(word)) return true; v = await this.do('look'); typed = false; if (this.steps.filter(s => s === `click "${b.label}"`).length < 2) continue; } }
      const next = !boxes.length && pick(v, RX.add);
      if (next && this.steps.filter(s => s === `click "${next.label}"`).length < 3) { v = await this.click(next); continue; }
      const a = await this.think('Write a private note and save it', v, ways); if (!a) return false;
      if (a.do === 'fill') typed = true;
      v = await this.act(a, v, ways); if (a.do === 'click' && typed) { if (await this.kept(word)) return true; v = await this.do('look'); typed = false; }
    }
    return false;
  }
  // Saved means the app gives it back after a reload, not that it is still on the screen.
  async kept(word) { const before = (await this.do('where', { word })).calls.length; await this.do('reload'); const w = await this.do('where', { word }); return w.shown || w.calls.length > before; }
}
