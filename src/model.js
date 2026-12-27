// The one place that talks to a language model. Used for three things only: finding an odd button,
// understanding what you typed, and putting the morning note in his own words. Never for a verdict.

// Some models think before they write, and the thinking counts towards the limit. Too small a limit gives an empty answer.
const ROOM = 1500;

/** Providers send the answer as text, or as a list of parts. */
const read = content =>
  Array.isArray(content) ? content.map(p => (typeof p === 'string' ? p : (p.text ?? ''))).join('') : (content ?? '');

export function makeModel({ url, key, model = 'anthropic/claude-haiku-5.5', room = ROOM }) {
  async function once(messages, max, temperature) {
    const r = await fetch(`${url}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(45_000),
      headers: { 'content-type': 'application/json', ...(key && { authorization: `Bearer ${key}` }) },
      body: JSON.stringify({ model, max_tokens: max, temperature, messages }),
    });
    if (!r.ok) throw new Error(`the model answered ${r.status}`);
    const j = await r.json(),
      c = j.choices?.[0];
    return {
      text: read(c?.message?.content).trim(),
      why: `${c?.finish_reason ?? 'no reason given'}, ${j.usage?.completion_tokens ?? '?'} tokens of ${max}`,
    };
  }
  /** Asks, and if nothing comes back asks once more with a lot more room. Never returns an empty answer. */
  return async (messages, { temperature = 0 } = {}) => {
    const first = await once(messages, room, temperature);
    if (first.text) return first.text;
    const second = await once(messages, room * 4, temperature);
    if (second.text) return second.text;
    throw new Error(`the model sent back nothing twice (${first.why}; ${second.why})`);
  };
}

/** The first whole {...} in some text, however much the model chatted around it. */
export function firstJson(text) {
  for (let from = text.indexOf('{'); from >= 0; from = text.indexOf('{', from + 1)) {
    let deep = 0,
      quoted = false;
    for (let i = from; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '\\') i++;
        else if (c === '"') quoted = false;
        continue;
      }
      if (c === '"') quoted = true;
      else if (c === '{') deep++;
      else if (c === '}' && !--deep) {
        try {
          return JSON.parse(text.slice(from, i + 1));
        } catch {
          break;
        }
      }
    }
  }
  return null;
}
