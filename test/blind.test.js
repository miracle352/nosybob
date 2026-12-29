// Two of the blind apps, as a guard: one leaks only through a download link, one calls sign-up "Start tracking".
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const run = app => {
  execFileSync(process.execPath, ['blind/run.js', app], { stdio: 'ignore', timeout: 120_000 });
  return JSON.parse(readFileSync('blind/last-run.json', 'utf8')).rows[0];
};
test('a leak behind "Download all my notes" is found, and only the stranger gets in', () => {
  const r = run('minutes');
  assert.equal(r.outcome, 'caught');
  assert.deepEqual(r.who, ['stranger']);
});
test('"Start tracking" is how you join when the page also offers "Log in"', () => {
  const r = run('streaks');
  assert.equal(r.outcome, 'caught');
  assert.deepEqual(r.who, ['bob', 'stranger']);
});
