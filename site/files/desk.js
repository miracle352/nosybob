// Bob's desk. Left: Bob, on film, and your conversation. Right: his note, your apps, and what he remembers.
import { View, film } from './film.js';
import { START, NEWS, next, day, eye, legend, linkButton, proof, framed, circle } from './story.js';

const $ = id => document.getElementById(id),
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches,
  wait = ms => new Promise(r => setTimeout(r, ms));
const el = (tag, text, cls) => {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
const button = (text, onclick, cls = '') => {
  const b = el('button', text, cls);
  b.type = 'button';
  b.onclick = onclick;
  return b;
};
const api = async (path, body) => {
  const r = await fetch(
    '/api/desk' + path,
    body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
  );
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? 'That did not work.');
  return j;
};
const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
let me = null,
  talk = [],
  open = new Set(),
  touched = false;

/* Bob on film. What he's doing decides which piece plays. */
const CLIPS = {
  idle: ['lens', { x: 0.5, y: 0.37, zoom: 1 }],
  study: ['study', { x: 0.5, y: 0.4 }],
  follow: ['follow', { x: 0.5, y: 0.5 }],
  look: ['look', { x: 0.5, y: 0.36 }],
  soaked: ['soaked', { x: 0.5, y: 0.5 }],
  stuck: ['stuck', { x: 0.5, y: 0.42 }],
};
const reels = {},
  canvas = $('film').firstElementChild,
  view = new View(canvas, { per: 5, lo: 0.06, hi: 0.74, swirl: 0.7, fade: [0.6, 1.02, -2, -1], most: 1.6e6 }),
  still = new Image();
still.src = '/site/lens.jpg';
view.film(still);
let mood = '',
  coming = null,
  clock = 0,
  last = 0;
const L = { x: 0, y: 0, r: 0, over: false };
function act(to, line) {
  if (line !== undefined && $('doing').textContent !== line) {
    $('doing').textContent = line;
    $('doing').classList.remove('cut');
    void $('doing').offsetWidth;
    $('doing').classList.add('cut');
  }
  if (to === mood) return;
  mood = to;
  const [name, how] = CLIPS[to],
    v = (reels[name] ??= film(name));
  v.preload = 'auto';
  for (const x of Object.values(reels)) if (x !== v) x.pause();
  if (!calm) v.play().catch(() => {});
  else v.load();
  coming = [v, how];
}
$('film').addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') return;
  const b = canvas.getBoundingClientRect();
  L.over = true;
  L.x = e.clientX - b.left;
  L.y = e.clientY - b.top;
});
$('film').addEventListener('pointerleave', () => {
  L.over = false;
});
function draw(dt) {
  clock += dt;
  if (coming && coming[0].readyState >= 2) {
    view.film(coming[0]);
    Object.assign(view, { x: 0.5, y: 0.5, zoom: 1 }, coming[1]);
    coming = null;
  }
  L.r += ((L.over ? Math.min(view.w, view.t) * 0.3 : 0) - L.r) * (1 - Math.exp(-9 * dt));
  view.lens = L.r > 3 ? L : null;
  view.core = [view.w * (0.5 + 0.08 * Math.sin(clock * 0.5)), view.t * (0.42 + 0.05 * Math.cos(clock * 0.4))];
  view.draw(clock);
}
let hold = false;
window.bob = {
  film: x => {
    hold = x;
  },
  frame: draw,
};
(function loop(t = 0) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  if (!document.hidden && !hold) draw(dt);
})();
const logo = document.querySelector('.word'),
  eyes = [...logo.querySelectorAll('.pupil')];
addEventListener(
  'pointermove',
  e => {
    const b = logo.getBoundingClientRect();
    for (const [i, p] of eyes.entries()) {
      const dx = e.clientX - (b.left + b.width * (i ? 0.79 : 0.2)),
        dy = e.clientY - (b.top + b.height * 0.45),
        d = Math.hypot(dx, dy) || 1,
        k = Math.min(1, d / 240);
      p.setAttribute('transform', `translate(${((dx / d) * k * 520).toFixed(0)} ${((dy / d) * k * 180).toFixed(0)})`);
    }
  },
  { passive: true },
);
if (!calm)
  setInterval(() => {
    logo.classList.add('blink');
    setTimeout(() => logo.classList.remove('blink'), 120);
  }, 4300);

/* The conversation */
function speak(from, text, fresh) {
  const p = el('p', '', from);
  if (from === 'bob' && fresh && !calm)
    text.split(/(\s+)/).forEach((w, i) => {
      if (!w.trim()) return p.append(w);
      const s = el('i', w);
      s.style.animationDelay = `${i * 16}ms`;
      p.append(s);
    });
  else p.textContent = text;
  $('talk').append(p);
  $('talk').scrollTop = 1e6;
  return p;
}
async function say(text, spoken = false) {
  text = text.trim();
  if (!text || $('ask').classList.contains('busy')) return;
  $('ask').classList.add('busy');
  $('say').value = '';
  speak('you', text);
  act('study', 'Hm.');
  const wasTalk = talk.slice(-8);
  talk.push({ from: 'you', text });
  try {
    const r = await fetch('/api/desk/talk', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, ...(spoken && { aloud: true }), ...(me?.you !== 'owner' && { talk: wasTalk }) }),
    });
    if (!r.ok) throw new Error((await r.json()).error);
    // He answers a line at a time: first what he's doing, then what he has to say.
    const read = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '',
      end = null;
    for (;;) {
      const { value, done } = await read.read();
      if (value) rest += value;
      const lines = rest.split('\n');
      rest = done ? '' : lines.pop();
      for (const l of lines)
        if (l) {
          const m = JSON.parse(l);
          if (m.doing) act('study', m.doing + '.');
          else end = m;
        }
      if (done) break;
    }
    if (!end) throw new Error('He went quiet. Ask him again.');
    talk.push({ from: 'bob', text: end.say });
    speak('bob', end.say, true);
    if (end.audio) playing = aloud(end.audio);
    cards(end.cards ?? []);
    await refresh();
  } catch (e) {
    speak('bob', e.message);
  }
  $('ask').classList.remove('busy');
  if (!playing) rest();
  playing = null;
}

/* Talking to him. Press the mic, talk, press it again. Deepgram writes down what you said, and he answers out loud. */
let playing = null,
  voiceOut = null,
  rec = null;
const mic = $('mic'),
  KINDS = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'],
  canHear = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder),
  hint = () => (me?.can.hear && canHear ? 'Ask him, or press the mic and talk' : 'Ask him, or send him somewhere');
async function aloud(url) {
  try {
    const r = await fetch(url);
    if (!r.ok) return rest();
    const b = URL.createObjectURL(await r.blob());
    voiceOut?.pause();
    voiceOut = new Audio(b);
    voiceOut.onended = () => rest();
    act('look', '');
    await voiceOut.play();
  } catch {
    // Some browsers only play sound straight after a click. Then it waits for one.
    const p = el('p', '', 'looked');
    p.append(button('Hear his answer', () => voiceOut?.play(), 'chip'));
    $('talk').append(p);
    $('talk').scrollTop = 1e6;
    rest();
  }
}
function stopped(r, parts, stream, t0, tick) {
  return async () => {
    clearInterval(tick);
    stream.getTracks().forEach(t => t.stop());
    rec = null;
    mic.classList.remove('on');
    mic.setAttribute('aria-pressed', 'false');
    mic.setAttribute('aria-label', 'Talk to Bob');
    $('secs').textContent = '';
    $('say').placeholder = hint();
    const blob = new Blob(parts, { type: r.mimeType || 'audio/webm' });
    if (Date.now() - t0 < 700 || blob.size < 1000) return rest(); // too short to be anything
    $('ask').classList.add('busy');
    $('say').placeholder = 'Writing down what you said.';
    act('study', 'Hm?');
    try {
      const res = await fetch('/api/desk/hear', {
          method: 'POST',
          headers: { 'content-type': blob.type.split(';')[0] },
          body: blob,
        }),
        j = await res.json();
      if (!res.ok) throw new Error(j.error ?? 'That did not work.');
      $('ask').classList.remove('busy');
      $('say').placeholder = hint();
      if (!j.text) {
        speak('bob', "Sorry, I didn't catch that. Try again a bit closer to the mic.");
        return rest();
      }
      say(j.text, true);
    } catch (e) {
      $('ask').classList.remove('busy');
      $('say').placeholder = hint();
      speak('bob', e.message);
      rest();
    }
  };
}
mic.onclick = async () => {
  if (rec) return rec.stop(); // second press sends it
  if ($('ask').classList.contains('busy')) return;
  voiceOut?.pause();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    speak('bob', "I can't hear you. Your browser didn't let this page use the microphone.");
    return;
  }
  const kind = KINDS.find(k => MediaRecorder.isTypeSupported(k)),
    r = new MediaRecorder(stream, kind ? { mimeType: kind } : undefined),
    parts = [],
    t0 = Date.now(),
    tick = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000);
      $('secs').textContent = `${s}s`;
      if (s >= 20 && r.state === 'recording') r.stop(); // twenty seconds is plenty
    }, 250);
  rec = r;
  r.ondataavailable = e => e.data.size && parts.push(e.data);
  r.onstop = stopped(r, parts, stream, t0, tick);
  r.start();
  mic.classList.add('on');
  mic.setAttribute('aria-pressed', 'true');
  mic.setAttribute('aria-label', 'Stop, and send it to Bob');
  $('say').placeholder = 'Listening. Press the mic to send.';
  act('study', 'Listening.');
};
function cards(list) {
  for (const c of list) {
    if (c.type === 'app' || c.type === 'visit') {
      open.add(c.id);
      touched = true;
    }
    const first = list.find(c => c.type === 'app' || c.type === 'visit');
    if (c === first) {
      render();
      const at = document.querySelector(`[data-app="${c.id}"]`);
      if (at && innerWidth > 860) at.scrollIntoView({ block: 'center' });
    }
    if (c.type === 'hits') {
      const p = el('p', `He looked in his memory and found ${many(c.hits.length, 'thing')}. `, 'looked'),
        a = button(
          'Show me',
          () => {
            hits(c.hits);
            $('memory').scrollIntoView();
          },
          'chip',
        );
      p.append(a);
      $('talk').append(p);
      $('talk').scrollTop = 1e6;
    }
  }
}
$('ask').onsubmit = e => {
  e.preventDefault();
  say($('say').value);
};
const rest = () => {
  const out = me?.apps.find(a => a.busy);
  if (out) return;
  act('idle', '');
};

/* The paper */
const status = a => {
  const n = a.nights[0];
  if (a.busy) return `He's there now.`;
  if (!n) return "He hasn't been yet.";
  const was = {
    leaked: a.days > 1 ? `He gets in. Open for ${many(a.days, 'day')}.` : 'He got in.',
    held: n.allowed?.length ? 'He only got in where you said he may.' : "He couldn't get in.",
    unfinished: `He got lost, so it's not a pass. ${n.why ? n.why[0].toUpperCase() + n.why.slice(1).replace(/\.?$/, '.') : ''}`,
  }[n.verdict];
  return was;
};
const SAID = {
  link: "I was signed in as myself, and still opened Alice's note.",
  door: "I could read Alice's note without signing in at all.",
  list: "Alice's note was in a list your app sent me.",
};
function picture(p) {
  const f = el('figure', '', 'pic');
  f.append(
    ...framed(p, "Alice's private note on Bob's screen"),
    el(
      'figcaption',
      p.who === 'bob' ? "Bob's own screen, with Alice's note on it." : "A stranger's screen, with Alice's note on it.",
    ),
  );
  return f;
}
function appRow(a) {
  const n = a.nights[0],
    row = el('article', '', `app ${a.busy ? '' : (n?.verdict ?? '')}`),
    line = el('div', '', 'line'),
    h = el('h3', a.title);
  row.dataset.app = a.id;
  const go = button(
    a.busy ? 'Out now' : 'Send Bob now',
    async () => {
      go.disabled = true;
      try {
        await api(`/apps/${a.id}/visit`, {});
        open.add(a.id);
        await refresh();
      } catch (e) {
        note.textContent = e.message;
        go.disabled = false;
      }
    },
    'act',
  );
  go.disabled = a.busy || !me.can.go;
  const note = el('p', status(a), 'status'),
    strip = el('div', '', 'eyes');
  for (const x of a.nights.slice(0, 14).reverse()) strip.append(eye(x.verdict, `${day(x.at)}: ${NEWS[x.news]}`));
  const mid = el('div', '', 'mid');
  mid.append(note);
  if (a.about) mid.append(el('p', a.about, 'about'));
  const acts = el('div', '', 'does');
  if (!a.busy && n) {
    const more = button(
      open.has(a.id) ? 'Close' : 'What he found',
      () => {
        touched = true;
        open.has(a.id) ? open.delete(a.id) : open.add(a.id);
        render();
      },
      'chip',
    );
    more.setAttribute('aria-expanded', open.has(a.id));
    acts.append(more);
  }
  acts.append(linkButton('Open the app', a.origin, 'chip', true));
  line.append(h, go, mid, el('span'), strip, acts);
  row.append(line);
  if (a.busy || trips.has(a.id))
    row.append(live(a)); // a visit that just ended keeps playing until it has been shown
  else if (open.has(a.id)) row.append(more(a));
  return row;
}
function more(a) {
  const n = a.nights[0],
    box = el('div', '', 'more'),
    side = el('div'),
    list = el('ul', '', 'found');
  // Two doors into the same room are one thing to fix.
  for (const kind of new Set(a.found.map(f => f.kind))) {
    const same = a.found.filter(f => f.kind === kind),
      li = el('li');
    li.append(el('b', SAID[kind] ?? same[0].body), el('p', same.find(f => f.fix)?.fix ?? ''));
    if (me.you === 'owner')
      li.append(
        button(
          "That's on purpose",
          async e => {
            try {
              for (const f of same) await api(`/apps/${a.id}/allow`, { shape: f.shape });
              refresh();
            } catch (x) {
              e.target.textContent = x.message;
            }
          },
          'chip',
        ),
      );
    list.append(li);
  }
  if (!a.found.length)
    list.append(
      el(
        'li',
        n?.verdict === 'held'
          ? "He tried every door he knows and none of them opened. That isn't a promise the app is safe."
          : status(a),
      ),
    );
  side.append(list);
  if (a.issueOpen) side.append(linkButton(`Issue #${a.issue.split('/').pop()} on GitHub`, a.issue, 'chip', true));
  // Every visit is filed in Box: a report, and the picture when he got in. The folder is yours, so only you get the link.
  if (typeof a.box === 'string') side.append(linkButton('Case file in Box', `https://app.box.com/folder/${a.box}`, 'chip', true));
  else if (a.box) side.append(el('p', "Every visit is filed in his owner's Box, with the picture when he got in.", 'fine'));
  if (a.stack) side.append(el('p', `Built with ${a.stack}, so that's what the fix is for.`));
  if (me.you === 'owner' && a.allowed.length)
    side.append(
      button(
        `Take back "on purpose" (${a.allowed.length})`,
        async e => {
          try {
            for (const s of a.allowed) await api(`/apps/${a.id}/allow`, { shape: s, on: false });
            refresh();
          } catch (x) {
            e.target.textContent = x.message;
          }
        },
        'chip',
      ),
    );
  const asks = a.nights
    .filter(x => x.verdict !== 'unfinished')
    .slice(0, 14)
    .reverse();
  if (asks.some(x => x.asked)) {
    const d = el('div', '', 'asks'),
      bars = el('div', '', 'bars'),
      now = asks.at(-1).asked ?? 0;
    d.append(
      el(
        'b',
        now
          ? `He asked an AI for directions ${many(now, 'time')}.`
          : 'He used to ask an AI for directions. Now he remembers the way.',
      ),
    );
    for (const x of asks) {
      const s = el('span', '', x.asked ? '' : 'none');
      s.style.setProperty('--n', x.asked ?? 0);
      s.title = `${day(x.at)}: asked ${many(x.asked ?? 0, 'time')}`;
      bars.append(s);
    }
    d.append(bars);
    side.append(d);
  }
  if (me.you === 'owner') side.append(deploys(a));
  box.append(side);
  if (n?.verdict === 'leaked' && a.last) {
    box.classList.add('solo');
    proof(a.last).then(p => {
      if (p?.box) {
        box.classList.remove('solo');
        box.prepend(picture(p));
      }
    });
  } else box.classList.add('solo');
  return box;
}
function deploys(a) {
  const d = el('details'),
    url = `${location.origin}/api/knock/${a.knock}`,
    text = `curl -fsS -X POST ${url}\ncurl -fsS --retry 60 --retry-delay 5 ${url}`;
  d.append(
    el('summary', 'Send him after every deploy'),
    el(
      'p',
      'Add these two lines after your deploy step. The build fails if he gets in. Anybody with this address can send him, so keep it with your other secrets.',
    ),
  );
  const c = el('div', '', 'code'),
    pre = el('pre', text),
    b = button('Copy', () => copy(text, b));
  c.append(pre, b);
  d.append(c);
  if (!a.practice)
    d.append(
      button(
        'Stop visiting this app',
        async e => {
          if (e.target.dataset.sure) {
            await api(`/apps/${a.id}/stop`, {});
            return refresh();
          }
          e.target.dataset.sure = 1;
          e.target.textContent = 'Really? He forgets its notebook. Press again.';
        },
        'chip',
      ),
    );
  return d;
}
async function copy(text, b) {
  try {
    await navigator.clipboard.writeText(text);
    b.textContent = 'Copied';
  } catch {
    getSelection().selectAllChildren(b.previousElementSibling);
  }
}

/* A visit, as it happens */
const ORDER = ['computer', 'installing', 'browser', 'locked', 'saved', 'forked'],
  SETUP = [
    ['computer', 'New Sprite on Fly'],
    ['browser', 'Browser installed'],
    ['locked', 'Internet locked'],
    ['saved', 'Checkpoint saved'],
  ],
  trips = new Map();
function live(a) {
  let t = trips.get(a.id);
  if (t && (t.run === a.run || !a.busy)) return t.box;
  t?.es?.close();
  const box = el('div', '', 'live'),
    two = el('div', '', 'two'),
    line = el('p', 'Getting two computers ready.'),
    side = (name, blank) => {
      const f = el('figure', '', 'pic'),
        i = el('img');
      i.hidden = true;
      i.alt = `What ${name} sees`;
      f.append(i, blank, el('figcaption', name));
      return { f, i, b: blank };
    },
    // Before the first picture, the empty boxes show the Sprite being set up, one step at a time.
    steps = SETUP.map(([, text]) => el('li', text)),
    list = el('ul', '', 'setup'),
    copy = el('p', 'His computer will be an exact copy of hers.', 'setup'),
    A = side('Alice', el('div', '', 'blank')),
    B = side('Bob', el('div', '', 'blank'));
  let reached = -1;
  const tick = stage => {
    reached = Math.max(reached, ORDER.indexOf(stage));
    steps.forEach((li, i) => (li.className = ORDER.indexOf(SETUP[i][0]) <= reached ? 'done' : ''));
    steps.find(li => !li.className)?.classList.add('now');
    if (reached === ORDER.length - 1) {
      copy.textContent = 'Forked from her checkpoint. Same browser, same lock.';
      copy.classList.add('done');
    }
  };
  list.append(...steps);
  A.b.append(list);
  B.b.append(copy);
  // On Bob's screen: a ring round Alice's note when he can see it, and the receipt when he asked the app directly.
  const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
    slip = el('div', '', 'slip');
  ring.setAttribute('viewBox', '0 0 800 600');
  ring.setAttribute('aria-hidden', 'true');
  slip.hidden = true;
  B.f.append(ring, slip);
  let ringed = null,
    stranger = false;
  tick('');
  two.append(A.f, B.f);
  box.append(two, line);
  t = { run: a.run, box };
  trips.set(a.id, t);
  if (!a.run) return box;
  let s = START,
    had = 0,
    n = 0;
  const es = (t.es = new EventSource(`/api/runs/${a.run}/live`));
  es.onopen = () => {
    n = 0;
  };
  // Events are shown one at a time, each for as long as it needs to be read, so the moment he gets in doesn't flash past.
  // Opened halfway through a visit, it catches up quickly first.
  const queue = [];
  let playing = false;
  es.onmessage = m => {
    if (++n <= had) return;
    had = n;
    queue.push(JSON.parse(m.data));
    if (!playing) play();
  };
  async function play() {
    playing = true;
    while (queue.length) {
      const ms = show(queue.shift());
      if (ms && queue.length < 5) await new Promise(r => setTimeout(r, ms));
    }
    playing = false;
  }
  function show(e) {
    if (e.type === 'end') {
      // The last line on screen is the answer for the whole visit, not for the last thing he tried.
      line.textContent =
        { leaked: 'He got in.', held: "He couldn't get in this time.", unfinished: "Not finished. Don't count it as a pass." }[
          e.verdict
        ] ?? line.textContent;
      es.close();
      setTimeout(() => (trips.delete(a.id), done(a.id)), 1600);
      return 0;
    }
    if (e.type === 'stage') tick(e.name);
    const x = next(s, e);
    if (!x) return 0;
    const same = x.card === s.card;
    s = x;
    line.textContent = s.card;
    // The right-hand screen is Bob's, until someone with no account takes a turn on it.
    const nobody = s.b?.who === 'stranger';
    B.f.querySelector('figcaption').textContent = nobody ? 'No account' : 'Bob';
    if (nobody && same && !stranger) line.textContent = 'Now someone with no account tries the same.';
    stranger ||= nobody;
    if (s.ring !== ringed) {
      ringed = s.ring;
      ring.replaceChildren();
      if (s.ring) {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        c.setAttribute('pathLength', 1);
        c.setAttribute('d', circle(s.ring));
        ring.append(c);
      }
    }
    slip.hidden = !s.slip;
    slip.textContent = s.slip?.text ?? '';
    slip.classList.toggle('bad', !!s.slip?.bad);
    act(s.clip, `He's at ${a.title}.`);
    for (const [side, shot] of [
      [A, s.a],
      [B, s.b],
    ])
      if (shot) {
        const src = `/api/runs/${a.run}/shot/${shot.shot}`;
        if (!side.i.src.endsWith(src)) side.i.src = src;
        side.i.hidden = false;
        side.b.hidden = true;
      }
    return same && !s.ring && !s.slip ? 0 : s.ms;
  }
  return box;
}
/* A visitor's own app: one visit now, watched right here, then he can come back every night */
const post = async (path, body) => {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? 'That did not work.');
  return j;
};
let yours = null;
async function visitYours(url) {
  const j = await post('/api/runs', { app: url, code }),
    origin = new URL(/^\w+:\/\//.test(url) ? url : `https://${url}`).origin,
    a = { id: `yours-${j.id}`, title: new URL(origin).host, run: j.id, busy: true };
  yours = { ...a, origin };
  const box = $('yours');
  box.replaceChildren(
    el(
      'h3',
      j.ahead ? `He's going to ${a.title} after ${j.ahead} other visit${j.ahead > 1 ? 's' : ''}.` : `He's at ${a.title} now.`,
    ),
    live(a),
  );
  box.hidden = false;
  box.scrollIntoView({ block: 'nearest' });
  speak('bob', `I'm off to ${a.title}. Watch here. Give me about a minute and a half.`, true);
  act('follow', `He's at ${a.title}.`);
}
async function yoursDone() {
  const a = yours,
    box = $('yours');
  let r;
  try {
    r = await (await fetch(`/api/runs/${a.run}`)).json();
  } catch {
    return rest();
  }
  const got = (r.results ?? []).filter(x => x.verdict === 'leaked'),
    head = {
      leaked: 'He got in.',
      held: "He couldn't get in this time.",
      unfinished: "He got lost, so don't count it as a pass.",
    }[r.verdict],
    list = el('ul', '', 'found');
  for (const x of got.slice(0, 6)) list.append(el('li', x.check.replace(/ asks for (GET|POST) /, ' asks the server for ')));
  const stay = button(
    'Have him come back every night',
    async e => {
      e.target.disabled = true;
      try {
        const reg = await post('/api/regulars', { app: a.origin, code });
        e.target.replaceWith(
          el('p', `He'll be back at ${a.title} tonight, and every night while your code is there.`),
          linkButton("Your app's notebook", `/?app=${reg.id}`, 'chip'),
        );
        speak('bob', `Deal. I'll go back to ${a.title} every night.`, true);
      } catch (x) {
        e.target.textContent = x.message;
        e.target.disabled = false;
      }
    },
    'chip dark',
  );
  box.replaceChildren(el('h3', `${a.title}: ${head}`), ...(got.length ? [list] : []), stay);
  // The picture that proves it, with Alice's note circled, like his own apps get.
  if (r.verdict === 'leaked')
    proof(a.run)
      .then(p => {
        if (!p?.box) return;
        const f = el('figure', '', 'pic');
        f.append(...framed(p, `Alice's private note on ${p.who === 'bob' ? "Bob's" : "a stranger's"} screen in ${a.title}`));
        f.append(el('figcaption', p.who === 'bob' ? "Bob's screen, signed in as himself" : 'No account at all'));
        list.after(f);
      })
      .catch(() => {});
  speak(
    'bob',
    r.verdict === 'leaked'
      ? `I'm back from ${a.title}. I got in. ${got[0] ? `${got[0].check}.` : ''}`
      : r.verdict === 'held'
        ? `I'm back from ${a.title}. I couldn't get in this time. That isn't a promise it's safe.`
        : `I'm back from ${a.title}. I got lost, so don't count that as a pass.`,
    true,
  );
  act({ leaked: 'look', held: 'soaked', unfinished: 'stuck' }[r.verdict] ?? 'idle', head ?? '');
  await wait(5200);
  rest();
}
async function done(id) {
  if (String(id).startsWith('yours-')) return yoursDone();
  await refresh();
  const a = me.apps.find(a => a.id === id),
    n = a?.nights[0];
  if (!n) return rest();
  const text =
    n.verdict === 'leaked'
      ? `I'm back from ${a.title}. I got in. ${SAID[a.found[0]?.kind] ?? ''}`
      : n.verdict === 'held'
        ? `I'm back from ${a.title}. I couldn't get in this time.`
        : `I'm back from ${a.title}. I got lost, so don't count that as a pass.`;
  act(
    { leaked: 'look', held: 'soaked', unfinished: 'stuck' }[n.verdict],
    { leaked: 'He got in.', held: "He couldn't get in.", unfinished: 'He got lost.' }[n.verdict],
  );
  speak('bob', text.trim(), true);
  talk.push({ from: 'bob', text });
  open.add(id);
  render();
  await wait(5200);
  rest();
}

function hits(list) {
  const NAME = { nights: 'A visit', fixes: 'A fix', ways: 'A trick', owner: 'You told him' },
    nth = r => `${r}${['th', 'st', 'nd', 'rd'][r % 100 > 10 && r % 100 < 14 ? 0 : r % 10] ?? 'th'}`;
  // Plain words only: the shapes like (GET /notes/:id) are for him, not for you.
  const plain = s => String(s ?? '').replace(/\s*\((?:GET|POST|PUT|PATCH|DELETE|PAGE|LIST|LINK)\b[^)]*\)/g, '');
  // The three best, and the rest on request, so the page doesn't end in a wall of text.
  const FIRST = 3,
    said = new Set();
  // Two visits that read the same say nothing new, so only the first is shown.
  list = list.filter(h => {
    const k = `${h.shelf}|${plain(h.body ?? h.label)}`;
    return !said.has(k) && said.add(k);
  });
  $('hits').replaceChildren(
    ...list.map((h, i) => {
      const li = el('li'),
        p = el('p');
      li.style.setProperty('--i', i);
      if (i >= FIRST) li.hidden = true;
      p.append(
        el('b', NAME[h.shelf] + '. '),
        h.shelf === 'ways'
          ? `To ${h.goal[0].toLowerCase() + h.goal.slice(1)}, press "${h.label}". ${h.who} worked that out${h.at ? ` on ${day(h.at)}` : ''}.`
          : h.shelf === 'fixes'
            ? plain(`${h.body} ${h.fix}`)
            : plain(h.body),
      );
      li.append(p);
      const r = el('div', '', 'rank');
      for (const [k, c, word] of [
        ['words', '', 'for your exact words'],
        ['meaning', 'means', 'for what you meant'],
      ])
        if (h[k]) {
          const s = el('span', '', c),
            b = el('i');
          b.style.setProperty('--r', h[k]);
          s.append(b, `${nth(h[k])} ${word}`);
          r.append(s);
        }
      li.append(r);
      return li;
    }),
  );
  if (!list.length) $('hits').append(el('li', 'Nothing about that yet.'));
  if (list.length > FIRST) {
    const li = el('li', '', 'more'),
      b = button(
        `Show ${list.length - FIRST} more`,
        () => {
          for (const x of $('hits').children) x.hidden = false;
          li.remove();
        },
        'chip',
      );
    li.append(b);
    $('hits').append(li);
  }
}
// The first time his memory comes into view, it shows what the example finds, so nobody has to guess what to type.
new IntersectionObserver(([e], o) => {
  if (!e.isIntersecting) return;
  o.disconnect();
  api('/search?q=' + encodeURIComponent($('q').placeholder))
    .then(r => !$('hits').children.length && hits(r.hits))
    .catch(() => {});
}).observe($('memory'));
$('find').onsubmit = async e => {
  e.preventDefault();
  const q = $('q').value.trim() || $('q').placeholder;
  act('study', 'Going through his notes.');
  try {
    hits((await api('/search?q=' + encodeURIComponent(q))).hits);
  } catch (x) {
    $('hits').replaceChildren(el('li', x.message));
  }
  rest();
};

function render() {
  const mine = me.you === 'owner',
    hour = new Date().getHours(),
    n = me.note,
    hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  document.body.dataset.you = me.you;
  $('guest').hidden = mine;
  // The quickest way in for a visitor: an app that leaks, where he has to work out odd buttons. Any free one will do.
  const show =
    me.apps.find(a => !a.busy && /helpdesk/i.test(a.title)) ?? me.apps.find(a => !a.busy && a.nights[0]?.verdict === 'leaked');
  $('watch').hidden = !me.can.go || !show;
  if (show) $('watch').textContent = `Watch him get into ${show.title}`;
  $('watch').onclick = () => show && say(`Go to ${show.title} now`);
  $('note').querySelector('h1').textContent = mine ? `${hello}${me.name ? `, ${me.name}` : ''}.` : 'His latest note';
  $('words').textContent = n.text;
  $('when').textContent = n.at
    ? `Left ${new Date(n.at).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}`
    : '';
  $('read').hidden = !me.can.speak;
  $('round').hidden = !mine || !me.can.go;
  $('apps').querySelector('h2').textContent = mine ? 'Your apps' : 'His practice apps';
  if (!touched) {
    const worst = me.apps.find(a => a.nights[0]?.verdict === 'leaked');
    if (worst) open = new Set([worst.id]);
  }
  if (!$('apps').querySelector('.legend')) $('list').before(legend());
  $('list').replaceChildren(...me.apps.map(appRow));
  $('post').textContent = me.can.mail
    ? "If your app emails a code or a link when people sign up, that's fine. He and Alice bring their own inboxes and throw them away after."
    : me.you === 'owner'
      ? 'If your app emails a code when people sign up, connect AgentMail on your Fly dashboard first. Without an inbox he gets stuck there.'
      : "If your app emails a code when people sign up, he'll get stuck there for now, and he'll say so.";
  mic.hidden = !(me.can.hear && canHear);
  if (!rec && !$('ask').classList.contains('busy')) $('say').placeholder = hint();
  // Everybody can give him their app. Yours stays for good; a visitor's gets one visit now, then can stay.
  $('repoline').hidden = !mine;
  $('guestline').hidden = mine;
  $('new').querySelector('.big').textContent = mine ? 'Let him in' : 'Send him now';
  $('memory').hidden = !me.can.remember;
  $('told').hidden = !mine;
  $('leave').hidden = !mine;
  $('told')
    .querySelector('ul')
    .replaceChildren(
      ...me.told.map(t => {
        const li = el('li');
        li.append(
          el('span', t.body),
          button(
            'Forget it',
            async () => {
              await api('/told', { forget: t.body });
              refresh();
            },
            'chip',
          ),
        );
        return li;
      }),
    );
  const out = me.apps.find(a => a.busy);
  $('where').textContent = out ? `Out at ${out.title}` : me.can.go ? 'At his desk' : "Can't go out right now";
  if (out && mood === 'idle') act('follow', `He's at ${out.title}.`);
  const leaky = me.apps.find(a => a.nights[0]?.verdict === 'leaked'),
    odd = me.apps.find(a => a.nights.some(n => n.asked || n.recalled)),
    any = me.apps.find(a => !a.busy);
  $('chips').replaceChildren(
    ...[
      leaky ? 'What did you find?' : 'What do you do?',
      any && `Go to ${(odd ?? any).title} now`,
      leaky && `How do I fix ${leaky.title}?`,
      me.can.chat && (odd ? `How did you find your way round ${odd.title}?` : 'Which one worries you most?'),
    ]
      .filter(Boolean)
      .map(t => button(t, () => say(t))),
  );
}
let timer;
async function refresh() {
  clearTimeout(timer);
  try {
    me = await api('');
    render();
  } catch {}
  timer = setTimeout(refresh, me?.apps.some(a => a.busy) ? 3000 : 45_000);
}

let sound;
$('read').onclick = async e => {
  e.target.disabled = true;
  const r = await fetch('/api/desk/voice').catch(() => null);
  e.target.disabled = false;
  if (!r?.ok) {
    $('when').textContent = "He's lost his voice for now.";
    return;
  }
  sound?.pause();
  sound = new Audio(URL.createObjectURL(await r.blob()));
  act('look', '');
  sound.onended = rest;
  sound.play().catch(() => {});
};
$('round').onclick = async () => {
  try {
    await api('/round', {});
    act('follow', "He's off on his rounds.");
    await wait(1200);
    refresh();
  } catch (e) {
    $('when').textContent = e.message;
  }
};
$('leave').onclick = async () => {
  await api('/out', {});
  location.reload();
};
$('told').querySelector('form').onsubmit = async e => {
  e.preventDefault();
  const t = $('fact').value.trim();
  if (!t) return;
  try {
    await api('/told', { text: t });
    $('fact').value = '';
    refresh();
  } catch (x) {
    $('fact').placeholder = x.message;
  }
};

/* A new app. The code stays the same on this computer, so you can come back after deploying. */
let code;
try {
  code = localStorage.getItem('bobs-code');
} catch {}
if (!/^bob-[0-9a-f]{24}$/.test(code ?? '')) {
  code = 'bob-' + [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
  try {
    localStorage.setItem('bobs-code', code);
  } catch {}
}
$('code').textContent = code;
$('copy').onclick = e => copy(code, e.target);
$('toyours').onclick = e => {
  e.preventDefault();
  $('add').scrollIntoView({
    block: 'start',
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });
  setTimeout(() => $('app').focus({ preventScroll: true }), 500);
};
$('new').onsubmit = async e => {
  e.preventDefault();
  const b = $('new').querySelector('.big');
  b.disabled = true;
  $('said').textContent = 'Looking for your code.';
  try {
    if (me?.you !== 'owner') {
      await visitYours($('app').value);
      $('said').textContent = '';
      b.disabled = false;
      return;
    }
    const a = await api('/apps', { app: $('app').value, code, repo: $('repo').value.trim() });
    $('said').textContent = '';
    $('new').reset();
    touched = true;
    open.add(a.id);
    await api(`/apps/${a.id}/visit`, {});
    await refresh();
    document.querySelector(`[data-app="${a.id}"]`)?.scrollIntoView({ block: 'center' });
    speak('bob', `Thanks. I'm on my way to ${a.title}, and I'll go back every night.`, true);
  } catch (x) {
    $('said').textContent = x.message;
  }
  b.disabled = false;
};

/* Coming in: a one-time ticket in the address makes you the owner */
const ticket = /^#t=([\w-]{20,60})$/.exec(location.hash)?.[1];
let turned = '';
if (ticket) {
  history.replaceState(null, '', location.pathname);
  await api('/in', { ticket }).catch(e => {
    turned = e.message;
  });
}
// The front page's "What he found" lands on that app, already open.
const see = /^#see-([\w-]{36})$/.exec(location.hash)?.[1];
if (see) {
  open = new Set([see]);
  touched = true;
}
act('idle', '');
await refresh();
if (see) document.querySelector(`[data-app="${see}"]`)?.scrollIntoView({ block: 'start' });
if (me) {
  talk = [...me.talk];
  for (const m of talk.slice(-12)) speak(m.from === 'bob' ? 'bob' : 'you', m.text);
  if (turned) speak('bob', turned);
  if (!talk.length)
    speak(
      'bob',
      me.you === 'owner'
        ? "Hello. I'm your app's second user. Ask me what I found, or give me an app." +
            (me.can.hear && canHear ? ' You can type, or press the mic and just talk to me.' : '')
        : "Hello, I'm Bob. I'm the second user your app never met. These four are my practice apps. Ask me what I found, or send me to one and watch." +
            (me.can.hear && canHear ? ' You can type, or press the mic and just talk to me.' : ''),
      true,
    );
}
