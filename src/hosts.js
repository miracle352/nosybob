// Before Alice's network is locked: which other hosts does your app's own front page use? Its database, its sign-in
// service, its CDN. Those get through the lock too, and nothing else. Runs on Alice's Sprite while it can still reach
// the internet: node hosts.js, with APP set to your app's address. Prints a JSON list of host names.
import { chromium } from 'playwright-core';

// Backends that a page only calls once somebody signs in or saves, but whose address is already in its scripts.
export const BACKENDS =
  /\b[a-z0-9-]+\.(?:supabase\.co|supabase\.in|firebaseio\.com|firebasedatabase\.app|convex\.cloud|nhost\.run|hasura\.app|xata\.sh|clerk\.accounts\.dev)\b|\b(?:firestore|identitytoolkit|securetoken|firebasestorage|firebaseinstallations)\.googleapis\.com\b|\bcloud\.appwrite\.io\b|\bcognito-(?:idp|identity)\.[a-z0-9-]+\.amazonaws\.com\b|\b[a-z0-9]+\.appsync-api\.[a-z0-9-]+\.amazonaws\.com\b/gi;
const MOST = 12;

/** The other hosts a page used or names in its scripts, without the app's own. */
export function backends(app, requested = [], texts = []) {
  const own = new URL(app).hostname,
    out = new Set();
  for (const u of requested)
    try {
      const x = new URL(u);
      if (x.protocol === 'https:') out.add(x.hostname.toLowerCase());
    } catch {}
  for (const t of texts) for (const m of String(t).matchAll(BACKENDS)) out.add(m[0].toLowerCase());
  out.delete(own);
  return [...out].filter(h => h.includes('.') && !/^[\d.]+$|^\[|:/.test(h)).slice(0, MOST);
}

if (process.argv[1]?.endsWith('hosts.js') && process.env.APP) {
  const app = process.env.APP,
    requested = [],
    texts = [],
    reads = [];
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROME || undefined,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    const page = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
    page.on('request', q => requested.push(q.url()));
    page.on('response', r => {
      if (['script', 'document'].includes(r.request().resourceType()))
        reads.push(
          r
            .text()
            .then(t => texts.push(t.slice(0, 3_000_000)))
            .catch(() => {}),
        );
    });
    await page.goto(app, { waitUntil: 'load', timeout: 25_000 });
    await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
    await Promise.all(reads);
  } catch {
    // Whatever it saw before something went wrong still counts. Seeing nothing just means the lock stays tight.
  } finally {
    await browser?.close().catch(() => {});
  }
  console.log(JSON.stringify(backends(app, requested, texts)));
}
