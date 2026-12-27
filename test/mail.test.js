import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { pretendMail } from '../demo/pretend.js';
import { explore } from '../src/explore.js';
import { Eyes } from '../src/eyes.js';
import { codeIn, linksIn, words } from '../src/letters.js';
import { makeMail } from '../src/mail.js';
import { verdict } from '../src/runs.js';
import { posty } from './posty.js';

const chrome = process.env.CHROME ?? '/usr/bin/google-chrome',
  skip = !existsSync(chrome) && 'no browser here';

/** Alice and Bob visit an app that emails them first. */
async function visit(how, { inbox = true, ...more } = {}) {
  const am = await pretendMail(),
    app = posty({ how, send: am.deliver, ...more });
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${app.address().port}`,
    eyes = new Eyes({ origin, chrome }),
    said = [],
    post = inbox ? await makeMail({ url: am.url, pause: 40, patience: 1500 }).open(origin) : undefined;
  try {
    const o = await explore({ origin, code: 'c', send: c => eyes.do(c), mail: post, tell: e => said.push(e) });
    return { ...o, said, made: am.made, verdict: verdict(o.results), why: o.results.at(-1)?.why };
  } finally {
    await post?.close();
    assert.equal(am.boxes.size, 0, 'the inboxes are thrown away');
    await eyes.close();
    app.close();
    app.closeAllConnections();
    am.stop();
  }
}
const say = o => JSON.stringify(o.results, null, 1);

test('an emailed code, even from spam', { skip }, async () => {
  const o = await visit('code', { spam: true });
  assert.equal(o.verdict, 'leaked', say(o));
  assert.equal(o.made.length, 2);
  assert.equal(o.asked, 0);
  assert.deepEqual(
    o.said.filter(e => e.type === 'mail').map(e => `${e.who} ${e.what}`),
    ['alice waiting', 'alice code', 'bob waiting', 'bob code'],
  );
  assert.doesNotMatch(
    JSON.stringify(o.said.filter(e => e.type !== 'shot')),
    /agentmail\.to|"\d{6}"/,
    'no code and no address is ever written down',
  );
});
test('the same app without the hole: clean', { skip }, async () => {
  const o = await visit('code', { leaky: false });
  assert.equal(o.verdict, 'held', say(o));
});
test('six little boxes, one for each digit', { skip }, async () => {
  const o = await visit('digits');
  assert.equal(o.verdict, 'leaked', say(o));
});
test('a link to confirm, and then a sign-in', { skip }, async () => {
  const o = await visit('link');
  assert.equal(o.verdict, 'leaked', say(o));
});
test('no password at all, just an email', { skip }, async () => {
  const o = await visit('emailonly');
  assert.equal(o.verdict, 'leaked', say(o));
});
test('a link that leaves the app is not followed, and he says why', { skip }, async () => {
  const o = await visit('away');
  assert.equal(o.verdict, 'unfinished');
  assert.match(o.why, /goes to auth\.elsewhere\.example/);
});
test('an email that never comes is not a pass', { skip }, async () => {
  const o = await visit('never');
  assert.equal(o.verdict, 'unfinished');
  assert.match(o.why, /never came/);
});
test('without an inbox he says what would help', { skip }, async () => {
  const o = await visit('code', { inbox: false });
  assert.equal(o.verdict, 'unfinished');
  assert.match(o.why, /no inbox\. Connect AgentMail/);
});

test('finds the code and nothing else', () => {
  for (const [subject, text, want] of [
    ['Your code', 'Your verification code is 482913. It expires in 10 minutes.', '482913'],
    ['482913 is your Acme code', 'Hi there', '482913'],
    ['Sign in to Acme', 'Enter this code:\n\n7F3K9Q\n\nAcme Inc, 2026', '7F3K9Q'],
    ['Verify', 'Use 123-456 to verify your email', '123456'],
    ['Welcome', 'PIN: 4821', '4821'],
    ['Welcome to Acme', 'Thanks for joining in 2026. Call us on 08031234567.', null],
    ['Your order', 'Order 48291045 is on its way. Invoice 20261227.', null],
    ['Hello', '© 2026 Acme, 1600 Long Street, 94043', null],
    ['Confirm', 'Open https://a.b/confirm?code=998877 to confirm', null],
  ])
    assert.equal(codeIn(subject, text), want, text);
  assert.equal(words('<style>.x{1}</style><p>Your code</p><h1>12&nbsp;34</h1>'), 'Your code\n12 34');
  assert.deepEqual(
    linksIn(
      '<a href="https://a.b/unsubscribe">x</a><a href="https://a.b/">home</a><a href="https://a.b/verify?t=1&amp;u=2">go</a><a href="javascript:x">n</a>',
    ),
    ['https://a.b/verify?t=1&u=2', 'https://a.b/'],
  );
});
test('sweeps up only its own inboxes, and a full account leaves nothing behind', async () => {
  const am = await pretendMail({ limit: 2 }),
    mail = makeMail({ url: am.url });
  am.boxes.set('miracle@agentmail.to', []);
  am.boxes.set('nb-alice-0011aabb@agentmail.to', []);
  await assert.rejects(mail.open('https://a.b'), /limit/);
  await mail.sweep();
  assert.deepEqual([...am.boxes.keys()], ['miracle@agentmail.to']);
  await assert.rejects(mail.open('https://a.b'), /limit/);
  assert.deepEqual([...am.boxes.keys()], ['miracle@agentmail.to']);
  am.stop();
});
