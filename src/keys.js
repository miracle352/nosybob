// Who may sit at the desk. There is no password to guess or lose: `node up.js desk` makes a ticket on the Sprite
// that works once, within ten minutes, and trades it for a cookie. Only hashes are kept on disk.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

const hash = s => createHash('sha256').update(String(s)).digest('hex'),
  MINUTES = 10,
  DAYS = 60;
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const read = f => {
  try {
    return JSON.parse(readFileSync(f));
  } catch {
    return null;
  }
};
const write = (f, o) => {
  writeFileSync(f + '.tmp', JSON.stringify(o), { mode: 0o600 });
  renameSync(f + '.tmp', f);
};

export function makeTicket(dir) {
  const t = randomBytes(24).toString('base64url');
  write(`${dir}/ticket.json`, { hash: hash(t), until: Date.now() + MINUTES * 60_000 });
  return t;
}

export function makeKeys(dir) {
  const file = `${dir}/desk.json`,
    live = () => (read(file) ?? []).filter(s => s.until > Date.now());
  return {
    /** Ticket in, session out. The ticket is gone the moment it's used. */
    enter(ticket) {
      const t = read(`${dir}/ticket.json`);
      if (!t || t.until < Date.now() || !same(hash(ticket), t.hash)) return null;
      rmSync(`${dir}/ticket.json`, { force: true });
      const sid = randomBytes(32).toString('base64url');
      write(file, [...live(), { hash: hash(sid), until: Date.now() + DAYS * 864e5 }].slice(-10));
      return `bob=${sid}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${DAYS * 86400}`;
    },
    knows(cookie = '') {
      const sid = /(?:^|;\s*)bob=([\w-]{43})(?:;|$)/.exec(cookie)?.[1];
      return !!sid && live().some(s => same(s.hash, hash(sid)));
    },
    leave(cookie = '') {
      const sid = /(?:^|;\s*)bob=([\w-]{43})/.exec(cookie)?.[1];
      if (sid)
        write(
          file,
          live().filter(s => !same(s.hash, hash(sid))),
        );
      return 'bob=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0';
    },
  };
}
