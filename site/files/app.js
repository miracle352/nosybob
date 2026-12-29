// Nosy Bob's page. The run you see is real: pictures from Alice's and Bob's browsers, in the order they happened.
import { View, INK, film } from './film.js';
import { Fit } from './type.js';
import { START, END, NEWS, next, path, day, eye as EYE, circle, legend, linkButton, proof, framed } from './story.js';
document.documentElement.classList.add('js'); // only hide what will be drawn in when there's a script to draw it
const $ = id => document.getElementById(id),
  all = (q, e = document) => [...e.querySelectorAll(q)],
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches,
  touch = !matchMedia('(hover: hover) and (pointer: fine)').matches;
const wait = ms => new Promise(r => setTimeout(r, ms)),
  clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)),
  mix = (a, b, t) => a + (b - a) * t,
  step = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  glide = (rate, dt) => 1 - Math.exp(-rate * dt);
const el = (t, text, c) => {
  const e = document.createElement(t);
  if (text) e.textContent = text;
  if (c) e.className = c;
  return e;
};
await Promise.race([Promise.all(['900 100px Anybody', '600 20px Martian'].map(f => document.fonts.load(f))), wait(2500)]);

// One clock for everything that moves. Parts that are off screen don't run.
const parts = [],
  on = new Map(),
  watch = new IntersectionObserver(
    es => {
      for (const e of es)
        for (const p of on.get(e.target)) {
          p.seen = e.isIntersecting;
          for (const v of p.films ?? []) p.seen && !calm ? v.play().catch(() => {}) : v.pause();
          if (p.seen) p.enter?.();
        }
    },
    { rootMargin: '12% 0px' },
  );
const part = (node, p) => {
  parts.push(p);
  on.set(node, [...(on.get(node) ?? []), p]);
  watch.unobserve(node);
  watch.observe(node);
  return p;
};
let last = 0,
  clock = 0,
  hold = false,
  held = null;
const glass = $('glass');
const tick = (t, dt) => {
  clock += dt;
  held = null;
  for (const p of parts) if (p.seen) p.run?.(clock, dt);
  if (!held) glass.classList.remove('on');
};
const loop = t => {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  if (!document.hidden && !hold) tick(t, dt);
};
window.bob = {
  film: x => {
    hold = x;
  },
  frame: dt => tick(0, dt),
  parts,
}; // lets a script step the page frame by frame when filming it

// The visitor's magnifying glass.
const mouse = { x: innerWidth / 2, y: innerHeight / 2, t: -9, over: null };
addEventListener(
  'pointermove',
  e => {
    if (e.pointerType === 'touch') return;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.t = clock;
    mouse.over = e.target.closest?.('a,button,input') ? 'control' : (e.target.closest?.('[data-lens]')?.id ?? null);
  },
  { passive: true },
);
document.addEventListener('pointerleave', () => {
  mouse.over = null;
  mouse.t = -9;
});
const show = (x, y, r) => {
  held = r > 12;
  glass.classList.toggle('on', held);
  glass.style.transform = `translate(${x}px,${y}px) scale(${r / 100})`;
};

// Eyes. Every o in the logo looks at the pointer, and blinks now and then.
const words = all('.word').map(svg => ({
  svg,
  eyes: all('.eye', svg).map(g => {
    const e = g.querySelector('ellipse'),
      p = g.querySelector('.pupil');
    return {
      p,
      rx: e.rx.baseVal.value,
      ry: e.ry.baseVal.value,
      r: p.r.baseVal.value,
      cx: e.cx.baseVal.value,
      cy: e.cy.baseVal.value,
      x: 0,
      y: 0,
    };
  }),
  blink: 2 + Math.random() * 3,
}));
const gaze = { x: innerWidth * 0.3, y: innerHeight * 0.6 };
for (const w of words)
  part(w.svg.parentElement, {
    run(t, dt) {
      const b = w.svg.getBoundingClientRect(),
        k = b.width / 15110;
      for (const e of w.eyes) {
        const dx = gaze.x - (b.left + (e.cx - 130) * k),
          dy = gaze.y - (b.top + (e.cy + 1575) * k),
          d = Math.hypot(dx, dy) || 1,
          far = Math.min(1, d / 240);
        e.x += ((dx / d) * far * (e.rx - e.r) * 0.82 - e.x) * glide(9, dt);
        e.y += ((dy / d) * far * (e.ry - e.r) * 0.72 - e.y) * glide(9, dt);
        e.p.setAttribute('transform', `translate(${e.x.toFixed(0)} ${e.y.toFixed(0)})`);
      }
      if (!calm && t > w.blink) {
        w.svg.classList.add('blink');
        setTimeout(() => w.svg.classList.remove('blink'), 120);
        w.blink = t + (Math.random() < 0.2 ? 0.3 : 2.5 + Math.random() * 4);
      }
    },
  });
const blink = () => {
  for (const w of words) w.blink = 0;
};
part(document.body, {
  run(t, dt) {
    const quiet = t - mouse.t > 3 || touch;
    if (quiet) {
      gaze.x += (innerWidth * (0.5 + 0.42 * Math.sin(t * 0.7)) - gaze.x) * glide(3, dt);
      gaze.y += (innerHeight * (0.55 + 0.3 * Math.sin(t * 0.43)) - gaze.y) * glide(3, dt);
    } else {
      gaze.x = mouse.x;
      gaze.y = mouse.y;
    }
  },
});
// The tab's icon looks around too.
{
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  let was = '';
  const draw = () => {
    const a = Math.atan2(gaze.y - 0, gaze.x - innerWidth / 2),
      q = Math.round(a / (Math.PI / 4)),
      key = String(q);
    if (key === was || document.hidden) return;
    was = key;
    g.setTransform(0.64, 0, 0, 0.64, 0, 0);
    g.clearRect(0, 0, 100, 100);
    g.fillStyle = '#ff4a0a';
    g.beginPath();
    g.roundRect(0, 0, 100, 100, 22);
    g.fill();
    g.fillStyle = '#000';
    g.fillRect(17, 12, 19, 74);
    g.fillStyle = '#f3f1ec';
    g.beginPath();
    g.ellipse(55, 61, 33, 25, 0, 0, 7);
    g.fill();
    g.fillStyle = '#000';
    g.beginPath();
    g.arc(55 + Math.cos((q * Math.PI) / 4) * 14, 61 + Math.sin((q * Math.PI) / 4) * 8, 14, 0, 7);
    g.fill();
    const i = $('icon');
    i.type = 'image/png';
    i.href = c.toDataURL();
  };
  if (!calm && !touch && g.roundRect) setInterval(draw, 400);
}
let lastY = 0;
addEventListener(
  'scroll',
  () => {
    const y = scrollY;
    const h = document.querySelector('header').classList;
    h.toggle('away', y > lastY && y > 300);
    h.toggle('solid', y > innerHeight * 0.5);
    lastY = y;
  },
  { passive: true },
);

// Headings: a lens passes over each one as it arrives, and again under the pointer.
const passOver = f => ({
  films: [],
  t0: null,
  enter() {
    this.t0 ??= clock;
  },
  run(t, dt) {
    const b = f.el.getBoundingClientRect(),
      k = (t - this.t0 - 0.15) / 1.5;
    if (calm) return;
    if (k >= 0 && k <= 1.15) f.lens = { x: mix(-0.15, 1.15, k) * f.W, y: mix(0, b.height, step(0, 1, k)) };
    else if (t - mouse.t < 2 && mouse.y > b.top - 60 && mouse.y < b.bottom + 60)
      f.lens = { x: mouse.x - b.left, y: mouse.y - b.top };
    else f.lens = null;
    f.solve(dt);
  },
});
for (const h of all('h2.fit'))
  if (!h.classList.contains('url')) {
    const f = new Fit(h, { tall: 0.27, rest: h.closest('#peek') ? 80 : 76 });
    part(h, passOver(f));
  }

// First screen
{
  const sec = $('top'),
    h = new Fit(sec.querySelector('h1'), { rest: 62, tall: 0.25 }),
    v = film('lens'),
    still = new Image();
  v.preload = 'auto';
  still.src = '/site/lens.jpg';
  const view = new View(sec.querySelector('.film'), {
      h: 0.8,
      y: 0.47,
      edge: 0.2,
      per: 6.2,
      hi: 0.72,
      fade: [0.62, 0.84, -2, -1],
    }),
    L = { x: innerWidth / 2, y: innerHeight * 0.4, r: 0 },
    core = { x: 0, y: 0 };
  view.src = still;
  let born = null;
  core.x = L.x;
  core.y = L.y;
  part(sec, {
    films: [v],
    run(t, dt) {
      born ??= t;
      const age = t - born,
        W = view.w,
        H = view.t,
        tall = H > W;
      view.h = tall ? 0.6 : 0.86;
      view.y = tall ? 0.5 : 0.63;
      if (v.readyState >= 2) view.src = v;
      const b = sec.getBoundingClientRect(),
        mine = mouse.over === 'top' && !touch,
        rest = (!mine && t - mouse.t > 1.2) || touch;
      const big = clamp(Math.min(W, H) * 0.17, 62, 150),
        to = mine
          ? { x: mouse.x, y: mouse.y - b.top }
          : {
              x: W * (0.5 + (tall ? 0.2 : 0.13) * Math.sin(t * 0.62)),
              y: Math.min(
                H * (tall ? 0.42 : 0.47) + H * 0.11 * Math.sin(t * 0.93 + 1),
                sec.querySelector('.foot').offsetTop - big * 1.78,
              ),
            },
        g = glide(mine ? 16 : 3, dt);
      L.x += (to.x - L.x) * g;
      L.y += (to.y - L.y) * g;
      L.r += ((age < 1.1 || (calm && !mine) || mouse.over === 'control' ? 0 : mine || rest ? big : L.r) - L.r) * glide(7, dt);
      const c = glide(1.4, dt);
      core.x += (mix(W / 2, L.x, 0.6) - core.x) * c;
      core.y += (mix(H * 0.55, L.y, 0.6) - core.y) * c;
      view.core = [core.x, core.y];
      view.lens = L.r > 4 ? L : null;
      view.iris = calm || age > 1.6 ? 10 : step(0.1, 1.5, age) ** 1.6 * 1.5;
      view.draw(t);
      const q = h.el.getBoundingClientRect();
      h.lens = L.r > 10 ? { x: L.x - q.left, y: L.y + b.top - q.top } : null;
      h.solve(dt);
      if (b.bottom > innerHeight * 0.3 && L.r > 4) show(L.x, L.y + b.top, L.r);
    },
  });
}

// You be Bob
if ($('peek')) {
  const sec = $('peek'),
    text =
      'Dear diary. I told everyone I was ill on Friday. I was at a job interview. I got it. I start on the 12th and nobody here knows yet. Please let me tell them first.'.split(
        ' ',
      ),
    shut = sec.querySelector('.shut'),
    seen = sec.querySelector('.seen'),
    say = sec.querySelector('.say');
  const fill = p => text.forEach((w, i) => p.append(i < 2 ? w : el('i', w), ' '));
  fill(shut);
  fill(seen);
  shut.setAttribute('aria-label', 'A private note, blacked out.');
  const bars = all('i', shut),
    L = { x: 0, y: 0, r: 0 },
    k = 1.22;
  let read = 0,
    told = 0,
    route = 0;
  part(sec, {
    run(t, dt) {
      const b = $('diary').getBoundingClientRect(),
        mine = mouse.over === 'peek' && !touch && t - mouse.t < 4,
        big = clamp(innerWidth * 0.115, 74, 165),
        inside = b.top < innerHeight * 0.8 && b.bottom > innerHeight * 0.12;
      route = calm ? 0.34 : route + dt * (mine ? 0 : 0.11);
      const rows = Math.max(1, Math.round(b.height / (parseFloat(getComputedStyle(shut).fontSize) * 1.16))),
        at = (route % 1) * rows,
        row = Math.floor(at);
      const to = mine
          ? { x: mouse.x - b.left, y: mouse.y - b.top }
          : { x: b.width * (0.06 + 0.88 * (at - row)), y: ((row + 0.5) / rows) * b.height },
        g = glide(mine ? 16 : 5, dt);
      L.x += (to.x - L.x) * g;
      L.y += (to.y - L.y) * g;
      L.r += ((inside ? big : 0) - L.r) * glide(7, dt);
      // Scaling about the pointer makes it a real magnifier: the words under the glass are bigger than the bars around it.
      const px = L.x + seen.offsetLeft * -1,
        py = L.y - seen.offsetTop;
      seen.style.transformOrigin = `${px}px ${py}px`;
      seen.style.transform = `scale(${k})`;
      seen.style.clipPath = `circle(${L.r / k}px at ${px}px ${py}px)`;
      if (L.r > 30) {
        for (const i of bars)
          if (
            !i.done &&
            Math.hypot(i.offsetLeft + i.offsetWidth / 2 - L.x, i.offsetTop + i.offsetHeight / 2 - L.y) < L.r * 0.95
          ) {
            i.done = 1;
            i.classList.add('read');
            read++;
          }
        show(b.left + L.x, b.top + L.y, L.r);
      }
      if (!told && read > bars.length * 0.5) {
        told = 1;
        blink();
        say.textContent = "You just read it, and you're not Alice. That's all Bob does. If your app lets him, it'll let anybody.";
      }
    },
  });
}

// He walks in: the film moves when you scroll
const along = sec => {
  const b = sec.getBoundingClientRect();
  return clamp(-b.top / (b.height - innerHeight));
};
if ($('walk')) {
  const sec = $('walk'),
    sheet = new Image();
  sheet.decoding = 'async';
  const view = new View(sec.querySelector('.film'), {
      grid: 8,
      per: 5.6,
      lo: 0.1,
      hi: 0.8,
      swirl: 0.42,
      fade: [0.56, 0.9, -2, -1],
    }),
    caps = all('.caps p', sec);
  let p = 0,
    core = null;
  const load = new IntersectionObserver(
    e => {
      if (e[0].isIntersecting) {
        sheet.src = '/site/walk.jpg';
        load.disconnect();
      }
    },
    { rootMargin: '150% 0px' },
  );
  load.observe(sec);
  view.src = sheet;
  part(sec, {
    run(t, dt) {
      p += (along(sec) - p) * (calm ? 1 : glide(9, dt));
      const f = clamp((p - 0.1) / 0.74) * 63,
        tall = view.t > view.w;
      view.frame = Math.round(f);
      view.zoom = mix(1, tall ? 1.25 : 1.75, step(0.5, 0.95, p));
      view.x = mix(mix(tall ? 0.4 : 0.5, tall ? 0.86 : 0.58, step(0.2, 0.5, p)), tall ? 0.44 : 0.47, step(0.55, 0.85, p));
      view.y = mix(0.45, 0.56, step(0.4, 0.95, p));
      const k = [view.w * mix(0.34, 0.72, step(0.2, 0.5, p)) - view.w * 0.2 * step(0.55, 0.8, p), view.t * mix(0.3, 0.42, p)];
      core ??= k;
      core = [core[0] + (k[0] - core[0]) * glide(2, dt), core[1] + (k[1] - core[1]) * glide(2, dt)];
      view.core = core;
      view.iris = p > 0.93 ? mix(1.5, 0, step(0.93, 1, p)) : 10;
      view.draw(t);
      const n = p < 0.02 || p > 0.95 ? -1 : p < 0.3 ? 0 : p < 0.62 ? 1 : 2;
      caps.forEach((c, i) => c.classList.toggle('on', i === n));
    },
  });
}

// One number
if ($('number')) {
  const sec = $('number'),
    [dark, lit] = all('.side', sec),
    roll = f => {
      const c = f.lines.at(-1).ch.at(-1);
      c.s.className = 'roll';
      c.s.replaceChildren(el('i', '2'), el('i', '1'));
      c.set = w => {
        c.s.style.width = w + 'em';
      };
      f.digit = c;
    };
  const make = side => {
      const h = side.querySelector('h2'),
        f = new Fit(h, { tall: 0.3, rest: 56, push: 96, reach: 0.07, built: roll });
      return f;
    },
    fits = [make(dark), make(lit)],
    says = all('.line', dark);
  lit.querySelector('h2').removeAttribute('aria-label');
  let p = 0,
    was = false;
  part(sec, {
    run(t, dt) {
      p += (along(sec) - p) * (calm ? 1 : glide(8, dt));
      const turn = step(0.42, 0.56, p),
        flood = step(0.52, 0.82, p);
      for (const f of fits) {
        const l = f.lines.at(-1);
        f.lens = p > 0.2 ? { x: f.lines.length > 1 ? f.W * 0.5 : f.W * 0.985, y: l.mid ?? 0 } : null;
        f.solve(dt);
        f.digit.s.firstChild.style.marginTop = `${-turn * 0.86}em`;
      }
      says[0].classList.toggle('on', p < 0.26);
      says[1].classList.toggle('on', p >= 0.26);
      const b = fits[0].digit.s.getBoundingClientRect(),
        o = dark.getBoundingClientRect(),
        x = b.left + b.width / 2 - o.left,
        y = b.top + b.height / 2 - o.top;
      lit.style.clipPath =
        flood >= 1
          ? 'none'
          : `circle(${flood ** 1.6 * Math.hypot(Math.max(x, o.width - x), Math.max(y, o.height - y))}px at ${x}px ${y}px)`;
      if (flood > 0.3 !== was) {
        was = flood > 0.3;
        blink();
      }
    },
  });
}

// The run
const DOES = Object.fromEntries(['study', 'look', 'follow', 'soaked', 'stuck'].map(n => [n, film(n)])),
  hole = new View($('hole').firstElementChild, { per: 4.4, hi: 0.74, swirl: 0.6 });
hole.src = DOES.study;
const run = { me: null, events: [], states: [], i: -1, playing: false, left: 0, live: false, shots: new Map() };
const plain = c => c.replace(/ asks for (GET|POST) (\S+)/, ' asks the server for $2');
const shot = (id, n) => {
  const k = `${id}/${n}`;
  let i = run.shots.get(k);
  if (!i) {
    i = new Image();
    i.src = `/api/runs/${id}/shot/${n}`;
    run.shots.set(k, i);
  }
  return i;
};
const put = (f, e, name) => {
  const m = f.querySelector('img'),
    i = e && shot(run.me.id, e.shot);
  m.hidden = !e;
  f.querySelector('figcaption span').textContent = e ? path(e.url) : '';
  f.querySelector('b').textContent = e?.who === 'stranger' ? 'No account' : name;
  if (e) {
    if (m.src !== i.src) m.src = i.src;
    m.alt = `What ${name} sees at ${path(e.url)}`;
  }
};
let ringed = null;
const ring = b => {
  if (b === ringed) return;
  ringed = b;
  const s = $('ring'),
    p = s.firstElementChild;
  s.classList.remove('hit');
  if (!b) return p.removeAttribute('d');
  p.setAttribute('pathLength', 1);
  p.setAttribute('d', circle(b));
  void s.getBoundingClientRect();
  s.classList.add('hit');
};
function go(i) {
  const s = run.states[i];
  if (!s) return;
  run.i = i;
  run.left = s.ms / 1000;
  put($('alice'), s.a, 'Alice');
  put($('his'), s.b, 'Bob');
  ring(s.ring);
  $('his').classList.toggle('hit', !!s.ring || !!s.slip?.bad);
  const p = $('his').querySelector('.slip');
  p.hidden = !s.slip;
  p.textContent = s.slip?.text ?? '';
  p.classList.toggle('leaked', !!s.slip?.bad);
  const c = $('card');
  if (c.textContent !== s.card) {
    c.textContent = s.card;
    c.classList.remove('cut');
    void c.offsetWidth;
    c.classList.add('cut');
  }
  if (hole.src !== DOES[s.clip]) {
    const v = DOES[s.clip];
    v.preload = 'auto';
    for (const x of Object.values(DOES)) if (x !== v) x.pause();
    if (!calm) v.play().catch(() => {});
    hole.next = v;
  }
  if (s.kind === 'leaked') blink();
  $('scrub').value = i;
  [...$('ticks').children].forEach((n, j) => {
    n.classList.toggle('past', j <= i);
    n.classList.toggle('now', j === i);
  });
}
const add = s => {
  run.states.push(s);
  const t = el('i', '', s.kind);
  t.style.flexGrow = Math.sqrt(s.ms / 600);
  $('ticks').append(t);
  $('scrub').max = run.states.length - 1;
};
const label = () => {
  $('play').textContent = run.playing ? 'Pause' : run.i >= run.states.length - 1 && !run.live ? 'Play again' : 'Play';
};
const play = x => {
  run.playing = x;
  if (x && run.i >= run.states.length - 1 && !run.live) go(0);
  label();
};
function load(r) {
  Object.assign(run, { me: r, events: r.events ?? [], states: [], i: -1, playing: false, live: false });
  $('ticks').replaceChildren();
  let s = START;
  add(s);
  for (const e of run.events) {
    const n = next(s, e);
    if (n) {
      if (n.ms) add(n);
      s = n;
    }
  }
  close(r, s);
  for (const e of run.events) if (e.type === 'shot') shot(r.id, e.shot);
  go(0);
  $('scrub').disabled = $('play').disabled = $('hear').disabled = false;
  label();
}
function close(r, s) {
  const [card, clip] = END[r.verdict],
    proof = run.events.findLast(e => e.type === 'shot' && e.who === 'bob' && e.box);
  add({
    ...s,
    card,
    clip,
    kind: r.verdict === 'leaked' ? 'leaked' : '',
    slip: null,
    ...(proof ? { b: proof, ring: proof.box } : { ring: null }),
    ms: 1500,
  });
  found(r);
}
function found(r) {
  const bad = r.results.filter(x => x.verdict === 'leaked').length,
    end = run.events.find(e => e.type === 'end')?.t ?? 0;
  $('tally').textContent =
    r.verdict === 'leaked'
      ? `${r.results.length} tries. ${bad} ${bad === 1 ? 'way' : 'ways'} in.`
      : r.verdict === 'held'
        ? `${r.results.length} tries. He got nowhere.`
        : 'He got lost. Not a pass.';
  $('meta').textContent =
    `${new Date(r.at).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })}, ${r.practice ? `on ${path(r.origin).split('/')[0]}, one of the apps we made for him to practise on.` : r.origin + '.'} The whole visit took ${Math.round(end / 1000)} seconds.${r.verdict === 'held' ? " That isn't a promise the app is safe, only that these tries failed." : r.verdict === 'unfinished' ? ' ' + (r.why ?? r.results.find(x => x.verdict === 'unfinished')?.why ?? '') : ''}`;
  $('all').replaceChildren(
    ...r.results.map(x => {
      const li = el('li', '', x.verdict),
        s = el('span', plain(x.check));
      s.append(el('span', '. ' + x.why[0].toUpperCase() + x.why.slice(1) + '.'));
      li.append(el('b', { leaked: 'Got in', held: 'Kept out', unfinished: 'Got lost' }[x.verdict]), s);
      return li;
    }),
  );
  $('fix').replaceChildren(
    ...run.events
      .filter(e => e.type === 'fix' && e.fix)
      .map(f => {
        const d = el('div');
        d.append(el('strong', f.body), el('p', f.fix));
        if (f.seen) d.append(el('p', `Bob has met this in ${f.seen} earlier ${f.seen === 1 ? 'visit' : 'visits'}.`));
        return d;
      }),
  );
  $('found').hidden = false;
  $('stay').hidden = r.practice || r.verdict === 'unfinished';
}
let started = false;
part($('stage'), {
  enter() {
    if (!calm) hole.src?.play?.().catch(() => {});
  },
  run(t, dt) {
    if (hole.next && hole.next.readyState >= 2) {
      hole.src = hole.next;
      hole.next = null;
    }
    hole.core = [hole.w * 0.5, hole.t * 0.42];
    hole.draw(t);
    const b = $('stage').getBoundingClientRect();
    if (!started && run.states.length && b.top < innerHeight * 0.55) {
      started = true;
      play(true);
    }
    if (run.playing && (run.left -= dt * (calm ? 0.6 : 1)) <= 0) {
      if (run.i < run.states.length - 1) go(run.i + 1);
      else if (!run.live) play(false);
    }
  },
});
$('play').onclick = () => {
  started = true;
  play(!run.playing);
};
$('scrub').oninput = e => {
  started = true;
  run.playing = false;
  go(+e.target.value);
  label();
};
let sound;
$('hear').onclick = async () => {
  const r = await fetch(`/api/runs/${run.me.id}/voice`).catch(() => null);
  if (!r?.ok) {
    $('small').textContent = "Bob's voice isn't available right now.";
    return;
  }
  sound?.pause();
  sound = new Audio(URL.createObjectURL(await r.blob()));
  sound.play().catch(() => {});
};
function live(id, ahead) {
  started = true;
  sound?.pause();
  Object.assign(run, { me: { id }, events: [], states: [], i: -1, playing: true, live: true });
  $('ticks').replaceChildren();
  $('found').hidden = true;
  $('hear').disabled = true;
  $('play').disabled = $('scrub').disabled = false;
  let s = { ...START, card: ahead ? 'Bob is in the queue.' : 'Bob is on his way.' };
  add(s);
  go(0);
  label();
  $('small').textContent = 'This one is live. The first 45 seconds are two computers being set up from nothing.';
  $('run').scrollIntoView();
  const es = new EventSource(`/api/runs/${id}/live`);
  let had = 0,
    n = 0;
  es.onopen = () => {
    n = 0;
  };
  es.onmessage = async m => {
    if (run.me.id !== id) return es.close();
    const e = JSON.parse(m.data);
    if (++n <= had) return;
    had = n;
    run.events.push(e);
    if (e.type === 'start') return go(run.i);
    if (e.type === 'end') {
      es.close();
      const r = await fetch(`/api/runs/${id}`).then(r => r.json());
      run.me = { ...r, events: run.events, why: e.why };
      close(run.me, s);
      run.live = false;
      $('hear').disabled = false;
      return;
    }
    const x = next(s, e);
    if (x) {
      if (x.ms) add({ ...x, ms: Math.min(x.ms, 1000) });
      s = x;
    }
  };
}
const post = async body => {
  const r = await fetch('/api/runs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
};
$('live').onclick = async e => {
  e.target.disabled = true;
  try {
    const j = await post({});
    live(j.id, j.ahead);
  } catch (x) {
    $('small').textContent = x.message;
  }
  e.target.disabled = false;
};
fetch('/api/best')
  .then(r => (r.ok ? r.json() : null))
  .catch(() => null)
  .then(r => {
    if (run.live) return;
    if (r) {
      load(r);
      $('small').textContent =
        'Two real browsers on two separate computers. We only cut out the waiting. Drag the bar to look around.';
    } else $('small').textContent = 'No saved run yet. Run one live.';
  });

// His rounds
const LAST = { leaked: 'He got in.', held: "He couldn't get in.", unfinished: 'He got lost. Not a pass.' },
  PLACE = { 'dear diary': 'garden', pinboard: 'street', vault: 'safe', helpdesk: 'lions' };
fetch('/api/ground')
  .then(r => (r.ok ? r.json() : []))
  .catch(() => [])
  .then(apps => {
    tape(apps);
    if (!apps.length) return;
    $('rounds').hidden = false;
    $('rounds').querySelector('.lead').after(legend());
    $('beat').replaceChildren(
      ...apps.map((a, n) => {
        const w = a.nights[0],
          card = el('article', '', w?.verdict),
          pic = el('div', '', 'pic'),
          port = el('div', '', 'port'),
          c = document.createElement('canvas'),
          v = film(PLACE[a.name.toLowerCase()] ?? Object.values(PLACE)[n % 4]),
          body = el('div', '', 'body'),
          eyes = el('div', '', 'eyes'),
          last = a.nights.slice(0, 7).reverse(),
          acts = el('div', '', 'pair');
        port.append(c);
        pic.append(port);
        for (const x of last) eyes.append(EYE(x.verdict, `${day(x.at)}: ${NEWS[x.news]}`));
        body.append(
          el('h3', a.name),
          el('p', a.about, 'about'),
          el('p', last.length > 1 ? `His last ${last.length} visits` : 'His first visit', 'count'),
          eyes,
        );
        acts.append(linkButton('Open the app', a.origin, '', true), linkButton('What he found', `/desk#see-${a.id}`, ''));
        card.append(el('p', w ? LAST[w.verdict] : 'His first visit is tonight.', 'now'), pic, body, acts);
        const view = new View(c, { per: 3.6, lo: 0.1, hi: 0.72, swirl: 0.5 });
        view.src = v;
        v.preload = 'metadata';
        part(card, {
          films: [v],
          // The real picture is only fetched once somebody scrolls this far.
          enter() {
            if (w && !this.asked) {
              this.asked = true;
              proof(w.run).then(
                p =>
                  p &&
                  pic.prepend(
                    ...framed(
                      p,
                      p.box
                        ? `Alice's private note on ${p.who === 'bob' ? "Bob's" : "a stranger's"} screen in ${a.name}`
                        : `What Bob saw in ${a.name}`,
                    ),
                  ),
              );
            }
          },
          run(t) {
            view.core = [view.w * (0.5 + 0.1 * Math.sin(t * 0.5 + n * 2)), view.t * (0.55 + 0.08 * Math.cos(t * 0.4 + n))];
            view.draw(t);
          },
        });
        return card;
      }),
    );
  });
// The tape under the first screen: what he found last time, for real.
function tape(apps) {
  const box = $('tape').firstElementChild,
    items = [
      ...apps
        .filter(a => a.nights[0])
        .map(a => [
          `${a.name}: ${LAST[a.nights[0].verdict].replace(/^He /, '').replace(' Not a pass.', '')}`,
          a.nights[0].verdict,
        ]),
      ...(apps.length
        ? [[(n => `${n} ${n === 1 ? 'visit' : 'visits'} so far`)(apps.reduce((n, a) => n + a.nights.length, 0)), 'held']]
        : []),
      ['No AI decides who got in', 'held'],
      ['A computer each, then thrown away', 'held'],
    ];
  const one = () =>
    items.map(([t, v]) => {
      const s = el('span', '', v);
      s.append(EYE(v), t);
      return s;
    });
  box.append(...one(), ...one(), ...one(), ...one());
  let x = 0,
    v = 0,
    y = scrollY;
  part($('tape'), {
    run(t, dt) {
      if (calm) return;
      const s = Math.abs(scrollY - y) / Math.max(dt, 0.008);
      y = scrollY;
      v += (Math.min(s, 2400) * 0.35 - v) * glide(5, dt);
      x -= (58 + v) * dt;
      const w = box.scrollWidth / 4;
      if (-x > w) x += w;
      box.style.transform = `translate3d(${x}px,0,0)`;
    },
  });
}

// It's a word
{
  const word = 'alice-4d8d7d59cbb334a8',
    reply = `{"id":1,"text":"${word}"}`,
    need = document.querySelector('.need'),
    hay = document.querySelector('.hay');
  need.textContent = `Looking for ${word}`;
  hay.append('The app sent Bob ');
  const c = [...reply].map(x => {
      const i = el('i', x);
      hay.append(i);
      return i;
    }),
    from = reply.indexOf(word);
  let n = -1,
    left = 0,
    rest = 0;
  part($('match'), {
    run(t, dt) {
      if (calm) {
        c.forEach((x, i) => (x.className = i >= from && i < from + word.length ? 'ok' : ''));
        return;
      }
      if (rest > 0) {
        if ((rest -= dt) <= 0) {
          n = -1;
          c.forEach(x => (x.className = ''));
        }
        return;
      }
      if ((left -= dt) > 0) return;
      left = n >= from - 1 ? 0.055 : 0.03;
      if (n >= 0 && c[n].className === 'at') c[n].className = '';
      n++;
      if (n >= from + word.length) {
        rest = 3.2;
        blink();
        return;
      }
      c[n].className = n >= from ? 'ok' : 'at';
    },
  });
}
if (touch) {
  const rows = all('#kit li'),
    w = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('on', e.isIntersecting)), {
      rootMargin: '-46% 0px -46% 0px',
    });
  rows.forEach(r => w.observe(r));
}

// The twins draw themselves in when they come into view: Alice first, then Bob from her checkpoint.
{
  const t = $('twins');
  if (t) {
    [...t.querySelectorAll('.a.seg')].forEach((s, i) => s.style.setProperty('--o', i));
    t.querySelector('.k').style.setProperty('--o', 4.4);
    [...t.querySelectorAll('.tw-none, .b.seg')].forEach((s, i) => s.style.setProperty('--o', i ? 5 + i : 5));
    part(t, { enter: () => t.classList.add('on') });
  }
}

// The note he really left, and your own copy of him
fetch('/api/desk')
  .then(r => (r.ok ? r.json() : null))
  .catch(() => null)
  .then(d => {
    if (!d?.note?.at) return;
    const f = $('lastnote');
    if (!f) return;
    f.querySelector('blockquote').textContent = d.note.text;
    f.querySelector('figcaption').textContent =
      `The last note he left, on ${new Date(d.note.at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, about his four practice apps.`;
    f.hidden = false;
  });
$('take').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('setup').textContent);
    $('take').textContent = 'Copied';
  } catch {
    getSelection().selectAllChildren($('setup'));
  }
};

// Send him, and the last look
const backdrop = (sec, name, o, more) => {
  const v = film(name),
    view = new View(sec.querySelector('.film'), o);
  view.src = v;
  v.preload = 'none';
  part(sec, {
    films: [v],
    run(t, dt) {
      more?.(view, t, dt);
      view.draw(t);
    },
  });
};
{
  let c = null;
  backdrop($('send'), 'ride', { ink: INK.flame, per: 7.4, lo: 0.08, hi: 0.8, fade: [2, 3, 0.08, 0.3] }, (v, t, dt) => {
    const wide = v.w > v.t * 1.05;
    v.h = wide ? 1 : 0.5;
    v.x = wide ? 0.745 : 0.5;
    v.y = wide ? 0.635 : 0.5;
    v.edge = 0.2;
    const k = [v.w * v.x + Math.sin(t * 0.5) * 30, v.t * v.y];
    c ??= k;
    v.core = k;
  });
}
{
  const L = { x: 0, y: 0, r: 0 };
  backdrop(document.querySelector('footer'), 'window', { per: 5.6, edge: 0.14, lo: 0.06, hi: 0.74 }, (v, t, dt) => {
    v.h = 1;
    const b = v.canvas.getBoundingClientRect(),
      o = !touch && mouse.y > b.top && mouse.y < b.bottom - 40 && t - mouse.t < 4;
    L.r += ((o ? 110 : 0) - L.r) * glide(8, dt);
    L.x += (mouse.x - b.left - L.x) * glide(14, dt);
    L.y += (mouse.y - b.top - L.y) * glide(14, dt);
    v.lens = L.r > 4 ? L : null;
    v.core = [v.w * 0.58, v.t * 0.42];
    if (L.r > 14) show(L.x + b.left, L.y + b.top, L.r);
  });
}

// Your own app
const code = 'bob-' + [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
$('code').textContent = code;
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(code);
    $('copy').textContent = 'Copied';
  } catch {
    getSelection().selectAllChildren($('code'));
  }
};
$('go').onsubmit = e => {
  e.preventDefault();
  $('own').hidden = false;
  $('own').scrollIntoView({ block: 'nearest' });
};
$('sure').onclick = async e => {
  e.target.disabled = true;
  $('said').textContent = 'Checking your app.';
  try {
    const j = await post({ app: $('app').value, code });
    $('said').textContent = '';
    $('own').hidden = true;
    live(j.id, j.ahead);
  } catch (x) {
    $('said').textContent = x.message;
  }
  e.target.disabled = false;
};
const notebook = a => {
  $('nights').hidden = false;
  $('who').textContent =
    `For ${new URL(a.origin).host}. Keep this page's address if you want to come back to it. Delete the code from your app to stop him.`;
  $('book').replaceChildren(
    ...a.nights.map(n => {
      const li = el('li', '', n.verdict);
      li.append(el('b', day(n.at)), el('span', NEWS[n.news]));
      return li;
    }),
  );
  if (!a.nights.length) $('book').append(el('li', 'His first visit is tonight.'));
  $('issue').hidden = !a.issue;
  if (a.issue) {
    $('issue').replaceChildren(linkButton('See the GitHub issue', a.issue, 'btn line', true));
  }
};
const mine = new URLSearchParams(location.search).get('app');
if (/^[\w-]{36}$/.test(mine ?? ''))
  fetch('/api/regulars/' + mine)
    .then(r => (r.ok ? r.json() : null))
    .then(a => a && notebook(a))
    .catch(() => {});
$('come').onclick = async e => {
  e.target.disabled = true;
  try {
    const r = await fetch('/api/regulars', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ app: run.me.origin, code }),
      }),
      j = await r.json();
    if (!r.ok) throw new Error(j.error);
    history.replaceState(null, '', '?app=' + j.id);
    $('stay').hidden = true;
    notebook(j);
    $('nights').scrollIntoView();
  } catch (x) {
    $('meta').textContent = x.message;
  }
  e.target.disabled = false;
};
requestAnimationFrame(loop);
