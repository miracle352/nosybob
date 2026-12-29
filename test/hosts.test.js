// What gets through the lock besides your app: the services its own page uses, found before the lock goes on.
import assert from 'node:assert/strict';
import test from 'node:test';
import { backends } from '../src/hosts.js';

test('the hosts your page called, and backends named in its scripts, but never your own or a bare address', () => {
  const got = backends(
    'https://notes.example.com',
    [
      'https://notes.example.com/app.js',
      'https://cdn.jsdelivr.net/npm/x.js',
      'https://fonts.gstatic.com/a.woff2',
      'http://insecure.example.net/x',
      'https://10.0.0.5/metadata',
    ],
    [
      'const supabase = createClient("https://abcdefghijkl.supabase.co", "anon")',
      'fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${k}`)',
      'https://my-app-default-rtdb.firebaseio.com/notes.json',
      'nothing here mentions example.org',
    ],
  );
  assert.deepEqual(got.sort(), [
    'abcdefghijkl.supabase.co',
    'cdn.jsdelivr.net',
    'fonts.gstatic.com',
    'identitytoolkit.googleapis.com',
    'my-app-default-rtdb.firebaseio.com',
  ]);
});
test('a page that uses nothing else keeps the lock as tight as before', () =>
  assert.deepEqual(backends('https://a.example.com', ['https://a.example.com/'], ['<p>hi</p>']), []));
test('there is a ceiling', () =>
  assert.equal(
    backends(
      'https://a.example.com',
      Array.from({ length: 40 }, (_, i) => `https://h${i}.example.net/`),
    ).length,
    12,
  ));
