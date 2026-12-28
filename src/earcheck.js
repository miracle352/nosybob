// Run on the Sprite by up.js: Bob says a sentence through Deepgram, then listens to his own recording.
// If he hears it back, both his voice and his ears work for real.
import { rmSync } from 'node:fs';
import { connectors } from './gateway.js';
import { makeEars, makeVoice } from './voice.js';

const url = (await connectors()).deepgram;
if (!url) console.log("not connected. You can still type to him, he just can't speak or hear");
else
  try {
    const dir = '/tmp/nb-earcheck',
      sound = await makeVoice({ dir, url })('Bob, go to Pinboard now.', false),
      heard = await makeEars({ url })(sound, 'audio/mpeg', ['Bob', 'Pinboard']);
    rmSync(dir, { recursive: true, force: true });
    console.log(
      /pinboard/i.test(heard)
        ? `ok, both ways. He said a sentence, listened to it, and heard "${heard}"`
        : `he can speak, but listening to himself he heard "${heard || 'nothing'}"`,
    );
  } catch (e) {
    console.log(e.message);
  }
