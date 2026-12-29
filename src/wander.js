// Finding the way around an app nobody described to us. Plain rules first; the brain is only asked when they run out.
import { plain } from './memory.js';
const RX = {
  join: /\b(sign ?up|register|(create|make|open) (an |a |your |my )?(new |free )?account|new account|join|get started|new here)\b/i,
  // On a page that also offers "Log in", a button that starts or tries something is usually the way to join.
  start: /\b(start|try|begin)\b/i,
  login: /\b(log ?in|sign ?in)\b/i,
  go: /\b(sign ?up|register|create|join|continue|next|submit|get started)\b/i,
  add: /(\b(new|add|create|write|compose|start)\b|^\+$)/i,
  save: /\b(save|add|create|post|submit|publish|send|done|keep)\b/i,
  search: /\b(search|filter|find|ask)\b/i,
  never: /\b(delete|remove|pay|buy|checkout|upgrade|subscribe|log ?out|sign ?out|unsubscribe|cancel|invite)\b/i,
};
const hide = s => s.replace(/\w+-[0-9a-f]{6,}/g, '(private)');
const usable = v => v.items.filter(i => !i.away && !RX.never.test(i.label));
const has = (v, t) => usable(v).filter(i => i.type === t);
const pick = (v, ...rx) => {
  for (const r of rx) {
    const i = usable(v).find(i => ['button', 'link'].includes(i.kind) && r.test(i.label));
    if (i) return i;
  }
};

// Boxes that want the code from an email: one box, or one for each digit.
const codeBoxes = v => {
  const boxes = usable(v).filter(i => i.kind === 'box' && !['password', 'email', 'long'].includes(i.type)),
    split = boxes.filter(i => i.one);
  if (split.length >= 4) return split;
  const named = boxes.find(
    i =>
      i.otp ||
      (/\b(code|otp|pin|passcode|one.?time|verification)\b/i.test(i.label) &&
        !/promo|coupon|invit|refer|zip|post|country|discount/i.test(i.label)),
  );
  return named ? [named] : v.post && boxes.length === 1 ? boxes : [];
};

export class Person2 {
  constructor(name, who, send, brain, tell = () => {}, lessons, mail) {
    Object.assign(this, {
      name,
      who,
      send,
      brain,
      tell,
      lessons,
      mail,
      asked: 0,
      letters: 0,
      recalled: 0,
      steps: [],
      tips: [],
      used: new Map(),
    });
  }
  step(s) {
    this.steps.push(s);
    this.tell({ type: 'step', who: this.who, text: hide(s) });
  }
  do = (op, more = {}) => this.send({ who: this.who, op, ...more });
  async click(i) {
    this.step(`click "${i.label}"`);
    return this.do('click', { n: i.n });
  }
  /** The rules ran out. First see if somebody already worked this out, and only then ask the AI. */
  async think(goal, view, ways) {
    const items = usable(view).map(i => ({ ...i, label: hide(i.label) })),
      known = await this.remember(goal, items, ways);
    if (known?.move) return known.move;
    if (!this.brain || this.asked >= 8) return null;
    let a, i;
    // Models give up too easily. One that says "stuck", or points at nothing, gets asked once more.
    for (let go = 0; go < 2 && !i && this.asked < 8; go++) {
      this.asked++;
      this.tell({ type: 'think', who: this.who, text: goal });
      a = await this.brain({
        goal,
        view: { title: view.title, items },
        done: this.steps.slice(-6).map(hide),
        ways,
        hints: known?.hints,
        again: go > 0,
      }).catch(() => null);
      i = a && (a.do === 'click' || (a.do === 'fill' && a.with in ways)) ? items.find(i => i.n === a.n) : undefined;
    }
    if (!i) return null;
    this.tips.push({ goal, do: a.do, label: i.label.slice(0, 60), ...(a.do === 'fill' && { with: a.with }) });
    return a;
  }
  /** A lesson only counts when that very button is on this page. Near misses are passed on to the AI as hints. */
  async remember(goal, items, ways) {
    if (!this.lessons) return null;
    const found = await this.lessons.find(
      goal,
      items.map(i => i.label),
    );
    for (const w of found) {
      const i = items.find(i => plain(i.label) === plain(w.label) && (w.do === 'click' ? i.kind !== 'box' : i.kind === 'box')),
        key = goal + plain(w.label);
      if (!i || !plain(w.label) || (this.used.get(key) ?? 0) >= 2 || !(w.do === 'click' || (w.do === 'fill' && w.with in ways)))
        continue;
      this.used.set(key, (this.used.get(key) ?? 0) + 1);
      this.recalled++;
      this.tell({
        type: 'recall',
        who: this.who,
        goal,
        label: w.label,
        from: w.who,
        tonight: !!w.tonight,
        words: w.words ?? null,
        meaning: w.meaning ?? null,
      });
      return { move: { do: w.do, n: i.n, ...(w.with && { with: w.with }) } };
    }
    return { hints: [...new Set(found.map(w => w.label))].slice(0, 3) };
  }
  async act(a, view, ways) {
    const i = view.items.find(i => i.n === a.n);
    if (a.do === 'click') return this.click(i);
    this.step(`fill "${i.label}" with ${a.with}`);
    await this.do('fill', { n: a.n, value: ways[a.with] });
    return this.do('look');
  }

  async join({ email, password }) {
    const ways = { email, password, name: this.name };
    let v = await this.do('open', { url: '/' }),
      sent = 0,
      back = 0;
    for (let i = 0; i < 16; i++) {
      const pw = has(v, 'password');
      // The app may want proof that the email address is real before it lets anybody in.
      if (sent && !pw.length) {
        const boxes = codeBoxes(v),
          inside = usable(v).some(i => RX.add.test(i.label)) || v.items.some(i => /log ?out|sign ?out/i.test(i.label));
        if (!boxes.length && (!v.post || inside)) return true;
        if (this.letters >= 2) throw new Error('the app did not accept what was in the email');
        v = await this.confirm(boxes);
        continue;
      }
      // Confirmed, and now it wants them to sign in with the account they just made.
      if (this.letters && pw.length === 1 && back++ < 2) {
        for (const b of usable(v).filter(i => i.kind === 'box'))
          await this.do('fill', { n: b.n, value: b.type === 'password' ? password : email });
        const b =
          pick({ items: usable(v).filter(i => i.kind === 'button') }, RX.login, RX.go) ??
          has(v, undefined).find(i => i.kind === 'button');
        if (b) {
          v = await this.click(b);
          continue;
        }
      }
      const signin = pw.length === 1 && pick(v, RX.join) && !usable(v).some(i => i.kind === 'button' && RX.join.test(i.label));
      if (pw.length && !signin && sent < 2) {
        for (const b of usable(v).filter(i => i.kind === 'box' && !RX.search.test(i.label)))
          await this.do('fill', {
            n: b.n,
            value:
              b.type === 'password'
                ? password
                : b.type === 'email' || /mail/i.test(b.label)
                  ? email
                  : /user|handle/i.test(b.label)
                    ? email.split('@')[0].replace(/\W/g, '').slice(0, 20)
                    : b.type === 'number'
                      ? '30'
                      : b.type === 'date'
                        ? '1996-05-14'
                        : this.name,
          });
        for (const t of usable(v).filter(i => i.kind === 'tick' && (i.required || /agree|terms|accept/i.test(i.label))))
          await this.do('tick', { n: t.n });
        const b =
          usable(v).find(i => i.kind === 'button' && RX.go.test(i.label)) ??
          usable(v)
            .filter(i => i.kind === 'button')
            .at(-1);
        if (b) {
          sent++;
          v = await this.click(b);
          continue;
        }
      }
      const door = usable(v).some(l => RX.login.test(l.label)) ? [RX.start] : [],
        next = !pw.length || signin ? pick(v, RX.join, ...door, ...(i ? [] : [RX.login])) : null;
      if (next && this.steps.filter(s => s === `click "${next.label}"`).length < 2) {
        v = await this.click(next);
        continue;
      }
      // No password anywhere: just an email box. That's an app that emails you every time.
      const only = !pw.length && !sent && this.mail && has(v, 'email')[0],
        send =
          only && pick({ items: usable(v).filter(i => i.kind === 'button') }, RX.go, RX.login, /\b(send|e-?mail|code|link)\b/i);
      if (send) {
        await this.do('fill', { n: only.n, value: email });
        sent++;
        v = await this.click(send);
        continue;
      }
      const a = await this.think('Create a new account', v, ways);
      if (!a) return false;
      if (a.do === 'click' && pw.length) sent++;
      v = await this.act(a, v, ways);
    }
    return false;
  }
  /** Waits for the email, then types in the code or opens the link. What was in it is never written down anywhere. */
  async confirm(boxes) {
    if (!this.mail)
      throw new Error(
        `the app emailed ${boxes.length ? 'a code' : 'a link'}, and ${this.name} has no inbox. Connect AgentMail and he will`,
      );
    this.letters++;
    this.tell({ type: 'mail', who: this.who, what: 'waiting' });
    const got = await this.mail.next(this.who);
    if (got.none && got.elsewhere)
      throw new Error(`the link in the email goes to ${got.elsewhere}, and ${this.name}'s computer can only reach the app`);
    if (got.none) throw new Error('the app said it sent an email, and it never came');
    if (boxes.length && got.code) {
      this.tell({ type: 'mail', who: this.who, what: 'code' });
      if (boxes.length > 1) for (const [i, b] of boxes.entries()) await this.do('fill', { n: b.n, value: got.code[i] ?? '' });
      else await this.do('fill', { n: boxes[0].n, value: got.code });
      const v = await this.do('look');
      if (!codeBoxes(v).length) return v; // it moved on by itself
      const buttons = usable(v).filter(i => i.kind === 'button' && !/again|resend|back|change/i.test(i.label)),
        b = pick({ items: buttons }, /\b(verify|confirm|continue|submit|next|done|finish)\b/i, RX.go, RX.login) ?? buttons[0];
      return b ? this.click(b) : v;
    }
    if (!got.link) throw new Error('the email had no code or link we could use');
    this.tell({ type: 'mail', who: this.who, what: 'link' });
    return this.do('open', { url: got.link });
  }
  async write(word) {
    const text = `private note ${word}`,
      ways = { note: text };
    let v = await this.do('look'),
      typed = false;
    for (let i = 0; i < 12; i++) {
      const boxes = usable(v).filter(
          i => i.kind === 'box' && ['long', 'text', undefined].includes(i.type) && !RX.search.test(i.label),
        ),
        long = boxes.filter(b => b.type === 'long');
      if (boxes.length && !typed) {
        // The word goes in every box, so an app that lists only titles still gives it back.
        for (const b of boxes) await this.do('fill', { n: b.n, value: text });
        typed = true;
        const btns = usable(v).filter(i => i.kind === 'button'),
          b = pick({ items: btns }, RX.save) ?? (btns.length === 1 ? btns[0] : undefined);
        /* a form with one button: that's the one */ if (b) {
          v = await this.click(b);
          if (await this.kept(word)) return true;
          v = await this.do('look');
          typed = false;
          if (this.steps.filter(s => s === `click "${b.label}"`).length < 2) continue;
        }
      }
      // A page with one button and nothing to type in: whatever it's called, that's the one.
      const only = usable(v).filter(i => i.kind === 'button'),
        next =
          !boxes.length && (pick(v, RX.add) ?? (only.length === 1 && !/log|sign/i.test(only[0].label) ? only[0] : undefined));
      if (next && this.steps.filter(s => s === `click "${next.label}"`).length < 3) {
        v = await this.click(next);
        continue;
      }
      const a = await this.think('Write a private note and save it', v, ways);
      if (!a) return false;
      if (a.do === 'fill') typed = true;
      v = await this.act(a, v, ways);
      if (a.do === 'click' && typed) {
        if (await this.kept(word)) return true;
        v = await this.do('look');
        typed = false;
      }
    }
    return false;
  }
  // Saved means the app gives it back after a reload, not that it is still on the screen.
  async kept(word) {
    const before = (await this.do('where', { word })).calls.length;
    await this.do('reload');
    const w = await this.do('where', { word });
    return w.shown || w.calls.length > before;
  }
}
