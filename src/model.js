// The one place that talks to a language model. Used for three things only: finding an odd button,
// understanding what you typed, and putting the morning note in his own words. Never for a verdict.
export function makeModel({ url, key, model = 'anthropic/claude-haiku-5.5' }) {
  return async (messages, { max = 400, temperature = 0 } = {}) => {
    const r = await fetch(`${url}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(30_000),
      headers: { 'content-type': 'application/json', ...(key && { authorization: `Bearer ${key}` }) },
      body: JSON.stringify({ model, max_tokens: max, temperature, messages }),
    });
    if (!r.ok) throw new Error(`the model answered ${r.status}`);
    return (await r.json()).choices?.[0]?.message?.content ?? '';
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
