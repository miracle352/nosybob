// A small app that won't let anybody in before they've opened an email. `how` picks the kind of proof it wants.
import http from 'node:http';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';

const page = b => `<!doctype html><meta charset=utf-8><title>Posty</title><body>${b}`;
/** how: code, digits (six little boxes), link (then sign in), away (a link on another site), emailonly (no password at all), never (the email doesn't come). */
export function posty({ how = 'code', leaky = true, code = 'c', send, spam = false }) {
  const people = new Map(),
    sessions = new Map(),
    notes = [];
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'),
      route = `${q.method} ${u.pathname}`,
      me = sessions.get(/sid=([\w-]+)/.exec(q.headers.cookie ?? '')?.[1]);
    let raw = '';
    for await (const c of q) raw += c;
    const f = Object.fromEntries(new URLSearchParams(raw)),
      html = b => {
        r.writeHead(200, { 'content-type': 'text/html' });
        r.end(page(b));
      };
    const go = (to, sid) => {
        r.writeHead(303, { location: to, ...(sid && { 'set-cookie': `sid=${sid}; HttpOnly; Path=/` }) });
        r.end();
      },
      enter = email => {
        const sid = randomUUID();
        sessions.set(sid, email);
        go('/', sid);
      };
    const ask = email =>
      how === 'digits'
        ? html(
            `<h1>Check your email</h1><p>We sent a 6-digit code to ${email}</p><form method=post action=/verify><input type=hidden name=email value="${email}">${[0, 1, 2, 3, 4, 5].map(i => `<input name=d${i} maxlength=1 aria-label="Digit ${i + 1}" style="width:2em">`).join('')}<button>Verify</button><button type=button>Resend code</button></form>`,
          )
        : how === 'link' || how === 'away'
          ? html('<h1>Almost there</h1><p>We sent you a confirmation link. Open it to finish signing up.</p>')
          : html(
              `<h1>One more thing</h1><p>We emailed you a code.</p><form method=post action=/verify><input type=hidden name=email value="${email}"><label>Verification code <input name=code autocomplete=one-time-code></label><button type=button>Send again</button><button>Confirm</button></form>`,
            );

    if (u.pathname === '/.well-known/nosybob.txt') return r.end(code);
    if (route === 'POST /join') {
      if (!f.email || people.has(f.email)) return go('/');
      const p = {
          email: f.email,
          pw: f.pw,
          code: String(randomInt(100000, 999999)),
          token: randomBytes(12).toString('hex'),
          ok: false,
        },
        at = `http://${q.headers.host}`;
      people.set(p.email, p);
      const mail =
        how === 'link'
          ? {
              subject: 'Confirm your account',
              html: `<p>Hello</p><p><a href="${at}/privacy">Privacy</a> <a href="${at}/confirm?token=${p.token}&amp;x=1">Confirm</a></p>`,
            }
          : how === 'away'
            ? { subject: 'Confirm', html: '<a href="https://auth.elsewhere.example/verify?token=1">Confirm</a>' }
            : {
                subject: 'Welcome to Posty',
                html: `<style>.a{width:600000px}</style><div>Posty, 12 Long Street, 2026</div><p>Your verification code is</p><h2>${p.code.slice(0, 3)} ${p.code.slice(3)}</h2><p>It works for 10 minutes. Order 48291045.</p>`,
              };
      if (how !== 'never') setTimeout(() => send(p.email, { ...mail, spam }), 60);
      return ask(p.email);
    }
    if (route === 'POST /verify') {
      const p = people.get(f.email),
        got = how === 'digits' ? [0, 1, 2, 3, 4, 5].map(i => f[`d${i}`]).join('') : f.code;
      if (p && got === p.code) {
        p.ok = true;
        return enter(p.email);
      }
      return ask(f.email);
    }
    if (route === 'GET /confirm') {
      const p = [...people.values()].find(p => p.token === u.searchParams.get('token'));
      if (p) p.ok = true;
      return html(
        '<h1>Confirmed. Sign in.</h1><form method=post action=/login><input type=email name=email placeholder=Email><input type=password name=pw placeholder=Password><button>Log in</button></form>',
      );
    }
    if (route === 'POST /login') {
      const p = people.get(f.email);
      return p?.ok && p.pw === f.pw ? enter(p.email) : go('/');
    }
    const one = /^\/n\/(\d+)$/.exec(u.pathname);
    if (!me && !(leaky && one))
      return html(
        how === 'emailonly'
          ? '<h1>Posty</h1><form method=post action=/join><input type=email name=email placeholder="Your email"><button>Email me a code</button></form>'
          : '<h1>Posty</h1><form method=post action=/join><input type=email name=email placeholder=Email><input type=password name=pw placeholder=Password><button>Sign up</button></form>',
      );
    if (route === 'POST /add') {
      notes.push({ by: me, text: f.text });
      return go(`/n/${notes.length}`);
    }
    if (one) {
      const n = notes[one[1] - 1];
      return html(n && (leaky || n.by === me) ? `<p>${n.text}</p><a href="/">Home</a>` : 'Not found');
    }
    html(
      `<h1>Your notes</h1><form method=post action=/add><textarea name=text></textarea><button>Save</button></form>${notes.map((n, i) => (n.by === me ? `<a href="/n/${i + 1}">${n.text}</a>` : '')).join('')}<a href="/out">Log out</a>`,
    );
  });
  return srv;
}
