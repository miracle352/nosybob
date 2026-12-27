// Run on the Sprite by up.js: can he really make an inbox, get an email, read the code and clean up after himself?
import { connectors } from './gateway.js';
import { makeMail } from './mail.js';
const url = (await connectors()).agentmail;
if (!url) console.log('not connected. Apps that email a code will stop him');
else
  try {
    const mail = makeMail({ url, patience: 60_000 });
    await mail.sweep();
    const post = await mail.open('https://example.com');
    try {
      await post.send('alice', 'bob', 'Your code', 'Your verification code is 482913');
      const got = await post.next('bob');
      console.log(
        got.code === '482913'
          ? 'ok. He got an email and read the code in it'
          : `the inboxes work, but the test email ${got.none ? 'never came' : 'had no code he could read'}`,
      );
    } finally {
      await post.close();
      await mail.sweep();
    }
  } catch (e) {
    const missing = /'(\w+)' permission/.exec(e.message)?.[1];
    console.log(
      /missing_permission/.test(e.message)
        ? `connected, but this API key may not ${missing ? `do "${missing}"` : 'do that'}. Make a key with full access for the whole account, not inside one inbox`
        : e.message,
    );
  }
