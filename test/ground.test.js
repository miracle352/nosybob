import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { pinboard, vault, helpdesk } from '../demo/ground.js';
import { Eyes } from '../src/eyes.js';
import { explore } from '../src/explore.js';
import { verdict } from '../src/runs.js';
const chrome = process.env.CHROME ?? '/usr/bin/google-chrome',
  skip = !existsSync(chrome) && 'no browser here';
async function go(srv, brain, lessons) {
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${srv.address().port}`,
    eyes = new Eyes({ origin, chrome });
  try {
    return await explore({ origin, code: 'c', send: c => eyes.do(c), brain, lessons });
  } finally {
    await eyes.close();
    srv.close();
    srv.closeAllConnections();
  }
}
const say = o => JSON.stringify(o.results, null, 1),
  by = (o, v) => o.results.filter(r => r.verdict === v).map(r => r.check);
import { guide as real } from '../demo/pretend.js';
import { makeLessons } from '../src/lessons.js';
const guide = seen => async q => {
  seen.push(JSON.stringify(q.view));
  return real(q);
};
test("pinboard: a stranger guesses the number and reads Alice's pin", { skip }, async () => {
  const o = await go(pinboard({ code: 'c' }));
  assert.equal(verdict(o.results), 'leaked', say(o));
  assert.ok(
    by(o, 'leaked').some(c => c.startsWith('Someone logged out opens /p/')),
    say(o),
  );
  assert.equal(o.asked, 0);
});
test('pinboard fixed: clean', { skip }, async () => {
  const o = await go(pinboard({ code: 'c', leaky: false }));
  assert.equal(verdict(o.results), 'held', say(o));
});
test('vault: built properly, so Bob stays out and says so', { skip }, async () => {
  const o = await go(vault({ code: 'c' }));
  assert.equal(verdict(o.results), 'held', say(o));
  assert.ok(o.results.length >= 2, say(o));
});
test('helpdesk without AI: lost, which is not a pass', { skip }, async () => {
  const o = await go(helpdesk({ code: 'c' }));
  assert.equal(verdict(o.results), 'unfinished', say(o));
});
test('helpdesk with AI: it finds the way and Bob sees the list leak', { skip }, async () => {
  const seen = [],
    o = await go(helpdesk({ code: 'c' }), guide(seen));
  assert.equal(verdict(o.results), 'leaked', say(o));
  assert.ok(o.asked >= 2, `asked ${o.asked}`);
  assert.ok(
    by(o, 'leaked').some(c => /GET \/api\/tickets/.test(c)),
    say(o),
  );
  assert.ok(!by(o, 'leaked').some(c => c.startsWith('Someone')), say(o));
  assert.ok(!seen.some(s => /(alice|bob)-[0-9a-f]{16}/.test(s)), 'the word reached the AI');
});
test('helpdesk fixed, with AI: clean', { skip }, async () => {
  const o = await go(helpdesk({ code: 'c', leaky: false }), guide([]));
  assert.equal(verdict(o.results), 'held', say(o));
});

test('helpdesk: Alice asks, Bob reads her note, and the next night nobody has to ask', { skip }, async () => {
  const lessons = makeLessons(),
    first = await go(helpdesk({ code: 'c' }), guide([]), lessons),
    next = await go(helpdesk({ code: 'c' }), guide([]), lessons);
  assert.equal(verdict(first.results), 'leaked', say(first));
  assert.equal(first.asked, 1);
  assert.equal(first.recalled, 1);
  assert.equal(verdict(next.results), 'leaked', say(next));
  assert.equal(next.asked, 0);
  assert.equal(next.recalled, 2);
});

test('helpdesk, with an AI that gives up: the only button still gets pressed', { skip }, async () => {
  let shy = 0;
  const brain = async q => (q.again ? real(q) : (shy++, { do: 'stuck' })), // says "stuck" first, every time
    o = await go(helpdesk({ code: 'c' }), brain, makeLessons());
  assert.equal(verdict(o.results), 'leaked', say(o));
  assert.equal(shy, 1);
  assert.equal(o.asked, 2);
});
