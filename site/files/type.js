// Lines of type that always fill their width. Letters swell where a lens passes, and the rest give way.
const STOPS = [50, 75, 100, 125, 150],
  widths = new Map();
let ruler;
const TUCK = {
  Yo: -0.05,
  wo: -0.02,
  ry: -0.03,
  'y ': -0.03,
  'f ': -0.02,
  ' y': -0.03,
  'r ': -0.02,
  rk: 0,
  ay: -0.03,
  Wa: -0.04,
  Fo: -0.03,
  "t'": -0.03,
  "'s": -0.03,
  "'r": -0.03,
};
function widthsOf(ch) {
  let w = widths.get(ch);
  if (w) return w;
  if (!ruler) {
    ruler = document.createElement('span');
    ruler.className = 'ruler';
    const box = document.createElement('div');
    box.className = 'rulers';
    box.setAttribute('aria-hidden', 'true');
    box.append(ruler);
    document.body.append(box);
  }
  ruler.textContent = (ch === ' ' ? '\u00a0' : ch).repeat(10);
  w = STOPS.map(s => {
    ruler.style.fontVariationSettings = `"wdth" ${s},"wght" 900`;
    return ruler.getBoundingClientRect().width / 1000;
  });
  widths.set(ch, w);
  return w;
}
const at = (w, s) => {
    const i = Math.min(3, Math.max(0, Math.floor((s - 50) / 25))),
      f = (s - STOPS[i]) / 25;
    return w[i] + (w[i + 1] - w[i]) * f;
  },
  clamp = s => Math.min(150, Math.max(50, s));
export class Fit {
  constructor(el, o = {}) {
    this.el = el;
    Object.assign(this, { push: 74, reach: 0.15, big: Infinity, tall: 1, rest: 66, narrow: 700, lens: null, small: null }, o);
    el.setAttribute('aria-label', el.textContent);
    if (el.tagName !== 'H1' && el.tagName !== 'H2') el.setAttribute('role', 'text');
    el.classList.add('fit');
    this.size();
    new ResizeObserver(() => {
      if (Math.abs(el.clientWidth - (this.W ?? 0)) > 1 || innerHeight !== this.H) this.size();
    }).observe(el);
  }
  build() {
    const small = matchMedia(`(max-width: ${this.narrow}px)`).matches && !!this.el.dataset.narrow;
    if (this.small === small) return;
    this.small = small;
    this.el.replaceChildren();
    this.lines = (small ? this.el.dataset.narrow : (this.el.dataset.wide ?? this.el.getAttribute('aria-label')))
      .split('|')
      .map(text => {
        const l = document.createElement('span');
        l.className = 'ln';
        l.setAttribute('aria-hidden', 'true');
        this.el.append(l);
        return {
          el: l,
          ch: [...text].map((c, i) => {
            const s = document.createElement('span');
            s.textContent = c === ' ' ? '\u00a0' : c;
            l.append(s);
            return { s, w: widthsOf(c), up: 0, to: 0, k: TUCK[text.slice(i, i + 2)] ?? 0, last: this.rest };
          }),
        };
      });
    this.built?.(this);
  }
  // One size for every line: the biggest at which the longest line still fits while sitting narrow.
  size() {
    this.build();
    this.W = this.el.clientWidth;
    this.H = innerHeight;
    if (!this.W) return;
    const em = (l, b) => l.ch.reduce((n, c) => n + at(c.w, b) + c.k, 0);
    this.fs = Math.min(this.big, innerHeight * this.tall, ...this.lines.map(l => this.W / em(l, this.rest)));
    this.el.style.fontSize = this.fs + 'px';
    this.solve(0, true);
    for (const l of this.lines) l.mid = l.el.offsetTop + this.fs * 0.43;
  }
  // lens: {x, y} in the element's own pixels, or null.
  solve(dt, now) {
    if (!this.W) return;
    const reach = this.reach * Math.max(this.W, 460),
      ease = now ? 1 : 1 - Math.exp(-dt * 9);
    for (const l of this.lines) {
      let x = 0;
      if (this.lens) {
        const dy = (this.lens.y - (l.mid ?? 0)) / (this.fs * 0.95);
        for (const c of l.ch) {
          const w = at(c.w, c.last) * this.fs,
            d = (x + w / 2 - this.lens.x) / reach;
          c.to = this.push * Math.exp(-(d * d + dy * dy) * 1.5);
          x += w;
        }
      } else for (const c of l.ch) c.to = 0;
      let off = 0;
      for (const c of l.ch) {
        const u = c.up + (c.to - c.up) * ease;
        off += Math.abs(u - c.up);
        c.up = u;
      }
      if (off < 0.06 && !now) continue;
      const sum = b => l.ch.reduce((s, c) => s + (at(c.w, clamp(b + c.up)) + c.k) * this.fs, 0);
      let lo = 50,
        hi = 150;
      for (let i = 0; i < 9; i++) {
        const m = (lo + hi) / 2;
        sum(m) > this.W ? (hi = m) : (lo = m);
      }
      for (const c of l.ch) {
        const s = clamp(lo + c.up);
        if (Math.abs(s - c.last) > 0.2 || now) {
          c.last = s;
          c.s.style.fontVariationSettings = `"wdth" ${s.toFixed(1)},"wght" 900`;
          if (now && c.k) c.s.style.marginRight = c.k + 'em';
          c.set?.(at(c.w, s));
        }
      }
    }
  }
}
