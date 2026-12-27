// Finding the code or the link in an email. Plain rules: the email never goes near an AI.

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  nbsp: ' ',
  '#39': "'",
  '#x27': "'",
  '#x2F': '/',
  zwnj: '',
  '#8203': '',
};
const decode = s => s.replace(/&(#?\w+);/g, (all, k) => ENTITIES[k] ?? all);

/** What a person would read, one block per line. */
export const words = html =>
  decode(
    String(html ?? '')
      .replace(/<(style|script|head|title)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<(br|\/p|\/div|\/td|\/tr|\/h\d|\/li)[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .split('\n')
    .map(l => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

const CODE = /(?<![\w#$€£₦@./+-])(\d{3}[ -]\d{3}|\d{4,8}|(?=[A-Z]*\d)(?=\d*[A-Z])[A-Z\d]{6,8})(?![\w%@/-])/g;
const NEAR = /\b(code|otp|pin|passcode|one.?time|verif\w*|confirm\w*)\b/i;
const NOT = /\b(order|invoice|receipt|phone|call us|tel|suite|street|p\.?o\.? box|copyright|all rights)\b|©|\(c\)/i;

/** The sign-up code, or null. A number only counts when the email talks about a code around it, or gives it a line of its own. */
export function codeIn(subject = '', text = '') {
  let best = null;
  const lines = [subject, ...text.replace(/https?:\/\/\S+/g, ' ').split('\n')];
  lines.forEach((line, n) => {
    for (const m of line.matchAll(CODE)) {
      const code = m[1].replace(/[ -]/g, ''),
        alone = line.trim().replace(/[.:]$/, '') === m[1],
        around = line.slice(Math.max(0, m.index - 80), m.index + m[0].length + 50),
        before = lines.slice(Math.max(0, n - 2), n).join(' ');
      let score =
        (NEAR.test(around) ? 4 : 0) +
        (alone ? 3 : 0) +
        (alone && NEAR.test(before + subject) ? 2 : 0) +
        (code.length === 6 ? 1 : 0);
      if (NOT.test(around)) score -= 5;
      if (/^(19|20)\d\d$/.test(code) && !alone) score -= 4;
      if (score >= 4 && score > (best?.score ?? 0)) best = { code, score };
    }
  });
  return best?.code ?? null;
}

/** Every link in the email, the ones that look like "confirm your account" first. */
export function linksIn(html = '', text = '') {
  const found = [
    ...[...String(html ?? '').matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map(m => decode(m[1])),
    ...[...String(text ?? '').matchAll(/https?:\/\/[^\s<>"')\]]+/g)].map(m => m[0].replace(/[.,;]+$/, '')),
  ];
  const good = l => (/verif|confirm|activat|magic|token|code=|callback|sign-?in|log-?in/i.test(l) ? 0 : 1);
  return [...new Set(found)]
    .filter(l => /^https?:/i.test(l) && URL.canParse(l) && !/unsubscribe|preferences|privacy|terms/i.test(l))
    .sort((a, b) => good(a) - good(b));
}
