import { randomBytes } from 'node:crypto';
// A word nobody could guess or type by accident. If it turns up, it leaked.
export const makeSecret = who => `${who}-${randomBytes(8).toString('hex')}`;

const b64 = s => Buffer.from(s).toString('base64');
export function forms(secret) {
  // base64 depends on where the word sits in the text, so cover all three offsets
  const shifted = [0, 1, 2].map(n =>
    b64('x'.repeat(n) + secret)
      .slice(n ? n + 1 : 0)
      .replace(/=+$/, '')
      .slice(0, -2),
  );
  return {
    plain: secret.toLowerCase(),
    hex: Buffer.from(secret).toString('hex'),
    reversed: [...secret].reverse().join('').toLowerCase(),
    base64: shifted,
  };
}
export function find(secret, text) {
  const raw = String(text),
    low = raw.toLowerCase(),
    f = forms(secret);
  for (const k of ['plain', 'hex', 'reversed']) if (low.includes(f[k])) return k;
  return f.base64.some(s => raw.includes(s)) ? 'base64' : null;
}
