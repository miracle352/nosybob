// The web server on nosybob-home: the front page, Bob's desk, live runs, and the door your deploy script knocks on.
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { readFileSync, readdirSync } from 'node:fs';
import { owns } from './run.js';
import { verdict } from './runs.js';
import { line } from './voice.js';
import { safeOrigin } from './safe.js';

const SITE = new URL('../site/', import.meta.url),
  PAGES = { '/': 'index.html', '/desk': 'desk.html' };
const KIND = {
  svg: 'image/svg+xml',
  png: 'image/png',
  js: 'text/javascript',
  css: 'text/css',
  jpg: 'image/jpeg',
  mp4: 'video/mp4',
  woff2: 'font/woff2',
};
// Only files that are really in site/files can be asked for, so there is no path to climb out of.
const files = new Map(
  readdirSync(new URL('files/', SITE)).map(f => [
    '/site/' + f,
    { body: readFileSync(new URL('files/' + f, SITE)), type: KIND[f.split('.').pop()] },
  ]),
);
for (const f of files.values()) if (f.type?.startsWith('text/')) f.packed = gzipSync(f.body);
const pages = new Map(Object.entries(PAGES).map(([path, f]) => [path, readFileSync(new URL(f, SITE), 'utf8')]));
const RULES =
  "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const CODE = /^[\w-]{12,80}$/,
  LOST = "Bob couldn't find your code at /.well-known/nosybob.txt on that app. Put it there, deploy, and try again.";

const no = (status, message) => Object.assign(new Error(message), { status });
const pub = r => ({
  id: r.id,
  at: r.at,
  origin: r.origin,
  practice: r.practice,
  state: r.state,
  verdict: verdict(r.results),
  results: r.results,
});

export function home({ runs, regulars, desk, nightKey, voice, practice, owned = owns, check = safeOrigin }) {
  let round = { busy: false, last: null };
  const isNight = k => {
    const a = Buffer.from(String(k ?? '')),
      b = Buffer.from(nightKey ?? '');
    return b.length > 20 && a.length === b.length && timingSafeEqual(a, b);
  };

  return http.createServer(async (q, r) => {
    const send = (status, body, type = 'application/json', more = {}) => {
      r.writeHead(status, {
        'content-type': type,
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        'content-security-policy': RULES,
        'cache-control': /^(image|font|video)/.test(type)
          ? 'public, max-age=86400'
          : type.startsWith('text/')
            ? 'no-cache'
            : 'no-store',
        ...more,
      });
      r.end(type === 'application/json' ? JSON.stringify(body) : body);
    };
    const bytes = async max => {
      const all = [];
      let n = 0;
      for await (const c of q) {
        n += c.length;
        if (n > max) throw no(413, 'That recording is too long. Keep it under half a minute.');
        all.push(c);
      }
      return Buffer.concat(all);
    };
    const json = async (max = 4000) => {
      if (!/^application\/json/.test(q.headers['content-type'] ?? '')) throw no(415, 'Send JSON.');
      let b = '';
      for await (const c of q) {
        b += c;
        if (b.length > max) throw no(413, 'Too big');
      }
      return b ? JSON.parse(b) : {};
    };

    try {
      const u = new URL(q.url, 'http://x'),
        [, api, kind, id, more, extra] = u.pathname.split('/'),
        GET = q.method === 'GET',
        POST = q.method === 'POST';
      const who = q.headers['fly-client-ip'] ?? q.socket.remoteAddress;

      if (GET && pages.has(u.pathname)) return send(200, pages.get(u.pathname), 'text/html; charset=utf-8');
      if (GET && files.has(u.pathname)) return file(files.get(u.pathname), q, r, send);
      if (api !== 'api') return send(404, { error: 'Not found' });

      if (kind === 'desk' && desk) {
        // The desk answers only to its own page. Other sites, including other Sprites, can't press its buttons for you.
        if (POST && q.headers.origin && new URL(q.headers.origin).host !== q.headers.host) throw no(403, 'Wrong place.');
        const stream = () => {
          r.writeHead(200, {
            'content-type': 'application/x-ndjson',
            'cache-control': 'no-store',
            'x-accel-buffering': 'no',
            'x-content-type-options': 'nosniff',
          });
          return { send: x => r.write(JSON.stringify(x) + '\n'), end: x => r.end(JSON.stringify(x) + '\n') };
        };
        const parts = u.pathname.split('/').slice(3),
          sound = POST && parts[0] === 'hear';
        return await desk.handle({
          method: q.method,
          parts,
          query: u.searchParams,
          body: sound ? await bytes(2_000_000) : POST ? await json(12_000) : {},
          type: q.headers['content-type'],
          cookie: q.headers.cookie,
          who,
          stream,
          reply: (s, b, h, type) => send(s, b, type, h),
        });
      }

      if (kind === 'knock' && regulars) return knock(regulars, id, q, r, send);

      if (kind === 'runs' && POST && !id) {
        const { app, code } = await json(2000);
        if (!runs.start) throw no(503, 'Live runs are off right now.');
        if (app && !(typeof app === 'string' && typeof code === 'string' && CODE.test(code)))
          throw no(400, 'Give the address of your app and the code you put on it.');
        const origin =
          app &&
          (await check(app).catch(e => {
            throw no(400, e.message);
          }));
        if (app && !(await owned(origin, code))) throw no(403, LOST);
        return send(202, {
          id: runs.add({ ...(app ? { origin, code } : practice), practice: !app, who }).id,
          ahead: runs.waiting.length,
        });
      }

      if (kind === 'nightly' && regulars) {
        // only Fly's schedule knows this key
        if (!isNight(q.headers['x-night'])) return send(404, { error: 'Not found' });
        if (POST && !round.busy) {
          round = { busy: true, last: null };
          regulars.round().then(last => {
            round = { busy: false, last };
          });
        }
        return send(200, round);
      }
      if (kind === 'ground' && regulars && GET) return send(200, regulars.all.filter(a => a.mine).map(regulars.view));
      if (kind === 'regulars' && regulars) {
        if (GET) {
          const a = id ? regulars.get(id) : regulars.all.find(a => a.mine);
          return a ? send(200, regulars.view(a)) : send(404, { error: 'Bob does not visit that app.' });
        }
        if (POST && !id) {
          const { app, code } = await json(2000);
          if (typeof app !== 'string' || typeof code !== 'string' || !CODE.test(code))
            throw no(400, 'Give the address of your app and the code you put on it.');
          const origin = await check(app).catch(e => {
            throw no(400, e.message);
          });
          if (origin === practice?.origin || !(await owned(origin, code))) throw no(403, LOST);
          return send(201, regulars.view(regulars.add({ origin, code })));
        }
      }

      if (GET && kind === 'best') {
        const b = runs.best();
        return b ? send(200, { ...pub(b), events: b.events }) : send(404, { error: 'No saved run yet' });
      }
      const run = kind === 'runs' && runs.all.get(id);
      if (GET && run && !more) return send(200, pub(run));
      if (GET && run && more === 'shot') {
        const b = runs.shot(id, extra ?? '');
        return b ? send(200, b, 'image/jpeg') : send(404, { error: 'No picture' });
      }
      if (GET && run && more === 'voice' && voice) {
        if (['waiting', 'running'].includes(run.state)) throw no(409, 'Not finished');
        return send(200, await voice(line(run.results)), 'audio/mpeg');
      }
      if (GET && run && more === 'live') return live(runs, id, q, r);
      send(404, { error: 'Not found' });
    } catch (e) {
      if (r.headersSent) return r.end();
      if (e.status) return send(e.status, { error: e.message });
      console.error(e.message);
      send(e instanceof SyntaxError ? 400 : 500, { error: 'That did not work.' });
    }
  });
}

/** One file. Film can be asked for in parts, which is how Safari plays it. */
function file({ body, type, packed }, q, r, send) {
  if (type === 'video/mp4') {
    const part = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range ?? ''),
      size = body.length;
    r.setHeader('accept-ranges', 'bytes');
    if (part && (part[1] || part[2])) {
      const from = part[1] ? +part[1] : Math.max(0, size - part[2]),
        to = part[1] && part[2] ? Math.min(+part[2], size - 1) : size - 1;
      if (from > to) {
        r.setHeader('content-range', `bytes */${size}`);
        return send(416, { error: 'No such part' });
      }
      r.setHeader('content-range', `bytes ${from}-${to}/${size}`);
      return send(206, body.subarray(from, to + 1), type);
    }
  }
  const zip = packed && /gzip/.test(q.headers['accept-encoding'] ?? '');
  if (zip) {
    r.setHeader('content-encoding', 'gzip');
    r.setHeader('vary', 'accept-encoding');
  }
  return send(200, zip ? packed : body, type);
}

/** Watch a run as it happens. Someone who joins late gets everything from the start. */
function live(runs, id, q, r) {
  r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
  let stop = () => {};
  const beat = setInterval(() => r.write(': still here\n\n'), 15_000),
    done = () => {
      clearInterval(beat);
      stop();
    };
  q.on('close', done);
  stop = runs.watch(id, e => {
    r.write(`data: ${JSON.stringify(e)}\n\n`);
    if (e.type === 'end') {
      done();
      r.end();
    }
  });
}

/**
 * For deploy scripts, in two lines of curl:
 *   curl -fsS -X POST https://.../api/knock/KEY                        he sets off
 *   curl -fsS --retry 60 --retry-delay 5 https://.../api/knock/KEY     503 while he's out, 200 when he couldn't get in, 422 when he could
 */
function knock(regulars, key, q, r, send) {
  const a = regulars.knock(key);
  if (!a) return send(404, { error: 'Not found' });
  const say = (status, text, more) => send(status, text + '\n', 'text/plain; charset=utf-8', more),
    name = regulars.title(a);
  if (q.method === 'POST') {
    regulars.knocked(a);
    return say(202, `Bob is on his way to ${name}.`);
  }
  const k = regulars.knocks.get(a.id),
    d = regulars.desk(a),
    n = d.nights[0];
  if (k?.busy) return say(503, `Bob is still at ${name}.`, { 'retry-after': '5' });
  if (!n) return say(200, `Bob hasn't been to ${name} yet.`);
  if (n.verdict === 'leaked')
    return say(
      422,
      [`Bob got into ${name}.`, ...n.found.map(f => `- ${f.body}\n  ${f.fix ?? ''}`), d.issue ?? ''].join('\n').trim(),
    );
  return say(
    200,
    n.verdict === 'held'
      ? `Bob couldn't get into ${name} this time.`
      : `Bob got lost in ${name}, so this is not a pass. ${n.why ?? ''}`.trim(),
  );
}
