// What Bob says. Fixed lines chosen by code, so he can never claim something that didn't happen.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { verdict } from './runs.js';
export const line = rs => {
  const v = verdict(rs),
    bob = rs.some(r => r.verdict === 'leaked' && r.check.startsWith('Bob')),
    out = rs.some(r => r.verdict === 'leaked' && r.check.startsWith('Someone'));
  return v === 'leaked'
    ? bob
      ? `Hi. I'm Bob. I've never met Alice. This is her private note.${out ? " And you don't even need an account to read it." : ''}`
      : "Hi. I'm Bob. I didn't even sign in, and I can read Alice's private note."
    : v === 'held'
      ? "Hi. I'm Bob. I tried everything I know, and I couldn't get to Alice's note tonight."
      : "Hi. I'm Bob. I got lost before I could try anything, so don't count this as a pass.";
};
export const makeVoice = ({ dir, url, model = 'aura-2-orion-en' }) => {
  mkdirSync(dir, { recursive: true });
  // keep: fixed lines are said again and again, so they're kept on disk. A reply in a conversation is said once.
  return async (text, keep = true) => {
    const f = join(
      dir,
      createHash('sha256')
        .update(model + text)
        .digest('hex')
        .slice(0, 24) + '.mp3',
    );
    if (keep && existsSync(f)) return readFileSync(f);
    const r = await fetch(`${url}/v1/speak?model=${model}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok || !/audio/.test(r.headers.get('content-type') ?? '')) throw new Error(`voice answered ${r.status}`);
    const b = Buffer.from(await r.arrayBuffer());
    if (keep) writeFileSync(f, b);
    return b;
  };
};

/** Deepgram's speech recognition, for when you talk to him. `words` are names he should expect to hear, like your apps. */
export const AUDIO = /^audio\/(webm|ogg|mp4|mpeg|wav|x-wav|aac|x-m4a)$/;
export const makeEars =
  ({ url, model = 'nova-3' }) =>
  async (audio, type, words = []) => {
    const listen = async hint => {
      const q = new URLSearchParams({ model, smart_format: 'true' });
      if (hint) for (const w of words.slice(0, 20)) q.append('keyterm', w);
      const r = await fetch(`${url}/v1/listen?${q}`, {
        method: 'POST',
        headers: { 'content-type': type },
        body: audio,
        signal: AbortSignal.timeout(25_000),
      });
      if (r.status === 400 && hint && words.length) return listen(false); // a model that won't take names to listen for
      if (!r.ok) throw new Error(`hearing answered ${r.status}`);
      return ((await r.json()).results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '').trim();
    };
    return listen(true);
  };
