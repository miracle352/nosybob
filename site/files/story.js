// Turns what happened in a run into sentences and pictures. The front page and the desk tell it the same way.
export const path = u => {
  try {
    const x = new URL(u);
    return x.host.split('--')[0].replace(/\.sprites\.app$/, '') + x.pathname + x.hash;
  } catch {
    return '';
  }
};
export const STAGE = {
  computer: 'Alice gets a brand new computer, a Sprite on Fly.',
  installing: 'Putting a browser on it. This is the slow part.',
  browser: 'Her browser is ready.',
  locked: 'Her internet is locked. She can reach this app and the services it uses, nothing else.',
  saved: 'Her computer is saved as a checkpoint.',
  forked: 'Bob gets an exact copy of that checkpoint.',
};
export const START = { a: null, b: null, ring: null, slip: null, card: 'Lights out.', clip: 'study', ms: 500, kind: '' };
export const END = {
  leaked: ['Bob read her note.', 'look'],
  held: ["Bob couldn't get in.", 'soaked'],
  unfinished: ['Bob got lost.', 'stuck'],
};

/** Each event becomes one still state, so you can drag to any moment and see exactly what was on screen. */
export function next(s, e) {
  s = { ...s, kind: '', ms: 0 };
  const A = e.who === 'alice',
    who = A ? 'Alice' : 'Bob';
  if (e.type === 'stage' && STAGE[e.name]) return { ...s, card: STAGE[e.name], clip: 'study', ms: 750 };
  if (e.type === 'shot') {
    if (A) return { ...s, a: e, ms: 620 };
    const hit = !!e.box;
    return {
      ...s,
      b: e,
      ring: e.box,
      slip: null,
      ...(hit && {
        card: e.who === 'bob' ? "That's Alice's note." : 'No account, and there it is.',
        clip: 'look',
        kind: 'leaked',
      }),
      ms: hit ? 1500 : 620,
    };
  }
  if (e.type === 'step')
    return {
      ...s,
      card: /^click/.test(e.text) ? `${who} clicks ${e.text.replace(/^click /, '')}.` : `${who} fills in the form.`,
      clip: 'follow',
      ms: 520,
    };
  if (e.type === 'think')
    return { ...s, card: `${who} is stuck, and asks the AI the way.`, clip: 'stuck', kind: 'think', ms: 950 };
  if (e.type === 'recall')
    return {
      ...s,
      card:
        e.tonight && e.from !== who
          ? `${who} reads ${e.from}'s tip. It's "${e.label}".`
          : `${who} remembers this one. It's "${e.label}".`,
      clip: 'study',
      kind: 'recall',
      ms: 1100,
    };
  if (e.type === 'learn') return { ...s, card: `${who} writes that down for next time.`, clip: 'study', kind: 'recall', ms: 850 };
  if (e.type === 'mail')
    return {
      ...s,
      card: {
        waiting: `${who} waits for the email.`,
        code: `${who} types in the code from the email.`,
        link: `${who} opens the link in the email.`,
      }[e.what],
      clip: e.what === 'waiting' ? 'study' : 'follow',
      ms: 1000,
    };
  if (e.type === 'saved') return { ...s, card: A ? 'Alice saves her private note.' : 'Bob saves a note of his own.', ms: 1000 };
  if (e.type === 'result') {
    const out = e.check.startsWith('Someone'),
      ask = / asks for (\w+ )(\S+)/.exec(e.check),
      bad = e.verdict === 'leaked';
    return {
      ...s,
      kind: e.verdict,
      clip: bad ? 'look' : 'follow',
      card: bad
        ? out
          ? 'No account, and he still got it.'
          : ask
            ? 'He asks for it, and the app hands it over.'
            : "That's Alice's note."
        : ask
          ? out
            ? 'With no account, he gets nothing.'
            : 'He asks for it. Kept out.'
          : out
            ? 'Now with no account at all.'
            : 'Nothing there.',
      ...(ask && {
        ring: null,
        slip: {
          text: `Asked for ${ask[2]}. ${bad ? "The app sent back Alice's note." : e.verdict === 'held' ? 'Kept out.' : "Couldn't finish."}`,
          bad,
        },
      }),
      ms: bad ? 1700 : 900,
    };
  }
  return null;
}

export const NEWS = {
  started: 'Found a new way in.',
  fixed: "Couldn't get in any more.",
  better: 'One way in was closed. Another is still open.',
  still: 'Still open.',
  fine: "Couldn't get in.",
  lost: 'Got lost before he could try. Not a pass.',
};
export const day = d => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
/** One visit as an eye: wide open and orange when he got in, shut when he couldn't, a dotted outline when he got lost. */
export function eye(verdict, title) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 32 20');
  s.innerHTML =
    verdict === 'leaked'
      ? '<ellipse cx="16" cy="10" rx="15" ry="9.5" fill="#ff4a0a"/><circle cx="12" cy="10.5" r="5.4"/>'
      : verdict === 'held'
        ? '<path d="M1.5 9Q16 19 30.5 9" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>'
        : '<ellipse cx="16" cy="10" rx="14" ry="8.5" fill="none" stroke="#8d8880" stroke-width="2.4" stroke-dasharray="4 3.4"/>';
  if (!title) s.setAttribute('aria-hidden', 'true');
  else {
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', title);
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    t.textContent = title;
    s.prepend(t);
  }
  return s;
}
/** A hand-drawn circle around the word on an 800 by 600 picture. */
export function circle(b) {
  const x = Math.max(12, b.x),
    y = Math.max(12, b.y),
    w = Math.min(776 - x, b.w),
    h = Math.min(576 - y, b.h),
    cx = x + w / 2,
    cy = y + h / 2,
    a = w / 2 + 16,
    c = h / 2 + 16;
  return `M${cx - a * 0.7} ${cy - c * 0.9} C${cx + a * 0.5} ${cy - c * 1.45} ${cx + a * 1.12} ${cy - c * 0.5} ${cx + a} ${cy + c * 0.2} S${cx - a * 0.2} ${cy + c * 1.35} ${cx - a * 0.85} ${cy + c * 0.75} S${cx - a * 1.08} ${cy - c * 0.8} ${cx + a * 0.1} ${cy - c * 1.12}`;
}

/** What the eyes mean, wherever they're shown. */
export function legend() {
  const box = document.createElement('p');
  box.className = 'legend';
  const lead = document.createElement('span');
  lead.className = 'order';
  lead.textContent = 'One eye for each visit, newest on the right.';
  box.append(lead);
  for (const [v, text] of [
    ['leaked', 'He got in'],
    ['held', "He couldn't get in"],
    ['unfinished', "He got lost, so it doesn't count"],
  ]) {
    const s = document.createElement('span');
    s.append(eye(v), text);
    box.append(s);
  }
  return box;
}
/** A link that looks like a button. Ones that open a new tab say so with a small icon. */
export function linkButton(text, href, cls, out) {
  const a = document.createElement('a');
  a.className = cls;
  a.href = href;
  a.append(text);
  if (out) {
    a.target = '_blank';
    a.rel = 'noopener';
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 12 12');
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', 'opens in a new tab');
    s.innerHTML =
      '<path d="M4 1.5H1.5v9h9V8M7 1.5h3.5V5M10.2 1.8 5.4 6.6" fill="none" stroke="currentColor" stroke-width="1.6"/>';
    a.append(s);
  }
  return a;
}
const seen = new Map();
/** The picture that says it best: Alice's word on somebody else's screen, or else the last thing Bob saw. */
export function proof(run) {
  if (!seen.has(run))
    seen.set(
      run,
      fetch(`/api/runs/${run}/live`)
        .then(async r => {
          if (!r.ok) return null;
          const shots = (await r.text())
              .split('\n')
              .filter(l => l.startsWith('data: '))
              .map(l => JSON.parse(l.slice(6)))
              .filter(e => e.type === 'shot'),
            s = shots.findLast(e => e.who !== 'alice' && e.box) ?? shots.findLast(e => e.who === 'bob') ?? shots.at(-1);
          return s ? { src: `/api/runs/${run}/shot/${s.shot}`, box: s.who === 'alice' ? null : s.box, who: s.who } : null;
        })
        .catch(() => null),
    );
  return seen.get(run);
}
/** That picture, with her word circled if it's there. */
export function framed(p, alt) {
  const i = document.createElement('img'),
    out = [i];
  i.alt = alt;
  i.src = p.src;
  if (p.box) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
      c = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    s.setAttribute('viewBox', '0 0 800 600');
    s.setAttribute('aria-hidden', 'true');
    c.setAttribute('pathLength', 1);
    c.setAttribute('d', circle(p.box));
    s.append(c);
    out.push(s);
  }
  return out;
}
