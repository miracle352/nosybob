# Safety

Bob is a tool for getting into apps, so the first question is fair: what stops him being used against someone else? This is the whole list, with where each answer lives in the code.

| What could go wrong | What stops it | Where |
|---|---|---|
| Someone sends Bob to an app they don't own | He only visits an app that serves the owner's code at `/.well-known/nosybob.txt`. It's checked before every visit, it must match exactly, and redirects don't count. | [`src/run.js`](src/run.js) `owns`, [`src/regulars.js`](src/regulars.js) |
| Someone uses Bob to reach something inside a network | Only `https`, with no port and no password in the address. No IP addresses and no internal names. The name is looked up first, and private, loopback, link-local, carrier and cloud metadata ranges are refused. | [`src/safe.js`](src/safe.js) |
| An app tries to make Bob's browser go elsewhere, or send something out | Alice's and Bob's Sprites can reach that app's address and the hosts its own front page used or named in its scripts, each checked to be a public address, at most twelve, and nothing else. Both are deleted after the visit. | [`src/computers.js`](src/computers.js), [`src/hosts.js`](src/hosts.js) `allowOnly` |
| An app tries to trick Bob into using his keys | There are no keys on any Sprite. Connectors are only granted to Bob's home Sprite, and the two Sprites that open your app have none. | Fly connector settings, [`up.js`](up.js) |
| A bug in Bob touches other Sprites | His token can only make and delete Sprites whose names start with `nb-`. It can't see the Sprite he lives on. | [`src/computers.js`](src/computers.js) `sweep`, [`up.js`](up.js) |
| Bob does damage inside your app | He never presses anything that deletes, removes, pays, buys, upgrades, subscribes, cancels, invites or logs out. He only tries pages and requests Alice's own visit made, and download or export links she was shown (read only, never one that deletes, pays or signs out). He never guesses ids, and never replays Alice signing in. | [`src/wander.js`](src/wander.js) `RX.never`, [`src/explore.js`](src/explore.js) |
| Text on a page tells the AI what to do | The AI only sees button labels, marked as page data. It can only answer with the number of a button that's really there, and the same never-press list applies to its answer. | [`src/brain.js`](src/brain.js), [`src/wander.js`](src/wander.js) |
| The AI says an app is safe, or makes up a leak | Code decides every result by finding a random 16-character word. The AI can't change a result. The morning note is checked by code, and a note that promises an app is safe is thrown away. | [`src/secret.js`](src/secret.js), [`src/note.js`](src/note.js), [`src/bob.js`](src/bob.js) |
| A visitor runs up the bill | Three live runs a day per person, sixty a day in total, five in the queue. A daily limit on chat too. | [`src/runs.js`](src/runs.js), [`src/desk.js`](src/desk.js) |
| Someone takes over the owner's desk | No password. `node up.js desk` makes a ticket on the Sprite that works once, within ten minutes. Only hashes are stored. The cookie is `HttpOnly`, `Secure` and `SameSite=Strict`, and requests from other sites are refused. | [`src/keys.js`](src/keys.js), [`src/home.js`](src/home.js) |
| What Bob found ends up in public | Your own apps only get GitHub issues in a repo you name for them. The practice apps report to this repo. | [`src/github.js`](src/github.js) |
| Bob keeps private data | His memory stores the shape of a leak (`in GET /notes/:id`), never what a note said or anyone's ids. Pictures of apps that aren't his practice apps are deleted from his Sprite after a day; the proof picture for a leak goes to the owner's own Box. Inboxes and computers are deleted after every visit. Lessons from a stranger's app are never kept. | [`src/memory.js`](src/memory.js) `describe`, [`src/runs.js`](src/runs.js) `tidy`, [`src/mail.js`](src/mail.js), [`src/main.js`](src/main.js) |
| Your voice is kept | When you talk to him, the recording goes to Deepgram to be written down and Bob never saves it. His spoken answers are kept in memory for ten minutes, then dropped. Recordings are limited to 2 MB and count against the same daily limit as chat. | [`src/desk.js`](src/desk.js), [`src/voice.js`](src/voice.js) |
| An AI reads your email | Codes and links are found by plain rules. The email never goes to a model, and the code is never written down. | [`src/letters.js`](src/letters.js), [`src/wander.js`](src/wander.js) `confirm` |

## What it doesn't cover

- The code file proves you control the site, not that you're allowed to test it. It's the same check domain verification uses.
- He only looks for one kind of bug: one person seeing another person's private thing.
- "He couldn't get in" is not a promise the app is safe, and he never says it is.
