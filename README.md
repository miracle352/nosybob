# Nosy Bob

**Your app works. For you.**

A personal agent for people who build apps. He lives on your Fly Sprite and he has one job: every night he signs up to your app as somebody else, tries to read what your first user saved, and leaves you a note about it in the morning.

**[Talk to him](https://nosybob-home-b6vy6.sprites.app/desk)**: no sign-in. Press "Go to Helpdesk now" and watch him get in, live, on two real computers. · **[Front page](https://nosybob-home-b6vy6.sprites.app)**

[![Bob's desk during a visit. Alice's screen on the left, Bob's on the right, with Alice's private note circled in his ticket list.](docs/desk.jpg)](https://nosybob-home-b6vy6.sprites.app/desk)

## Why

Most of us test our apps alone. We sign up, save something, look at it, and it works. What we never check is whether a second person can see what the first one saved. That's the bug behind a lot of leaked data: the app checks that you're logged in, but not that the thing you asked for is yours.

You can't find it on your own, because you only have one pair of eyes and one account. Bob is the other one.

## Why this needs Sprites

Every visit takes two brand-new computers, one for Alice and one for Bob. Bob only makes sense on Sprites.

| Sprite feature | What it does for Bob |
|---|---|
| **Checkpoints and forks** | Alice's Sprite is checkpointed once her browser is installed and her network is locked. Bob's is forked from that checkpoint. They start as identical twins, so the only difference between them is who is signed in. If Bob sees Alice's note, the app gave it to him. Bob is ready about 6 seconds after Alice, instead of installing his own browser for half a minute. |
| **Network policy** | Both can reach your app, and the services its own front page uses, like its database or sign-in service. Nothing else. Before the lock goes on, Alice's browser opens your front page once and notes which hosts it calls or names in its scripts ([`src/hosts.js`](src/hosts.js)). Bob can't wander off to another site, and nothing on those computers can be sent anywhere else. |
| **A new computer for every visit** | Two fresh Sprites per visit, deleted at the end. Nothing carries over from one app to the next. |
| **Name-limited tokens** | His token can only make and delete Sprites named `nb-…`. It can't even see the Sprite Bob lives on. |
| **Connectors** | Pinecone, GitHub, AgentMail, Box, Deepgram and the model are all called through the gateway, and only from Bob's home. No key is on any Sprite. |
| **Automations** | Fly wakes him every night at 2:10 UTC for his rounds. |
| **Services with public URLs** | His desk, his front page and the four practice apps all run as services on his home Sprite, each at its own address. |
| **Sleep** | He sleeps between visits, so he only costs anything while he's working. |

## What Sprites taught us

Three things we found out building it. Each one changed the design.

- **A locked network re-signs HTTPS, and browsers don't trust it.** Once a Sprite's network is locked, its HTTPS traffic is re-signed with a certificate the Sprite trusts. Chromium keeps its own list, so every page failed with a certificate error. [`src/trust.js`](src/trust.js) copies the Sprite's extra certificate authorities into the browser's own store. Checking stays on.
- **A deleted Sprite keeps counting for a little while.** On the Free plan's three Sprites, a visit straight after another was refused with "no room" (402), because the last pair hadn't really gone yet. Bob now waits until they're gone, and waits for room instead of failing ([`src/computers.js`](src/computers.js)).
- **The order matters: install, lock, checkpoint, fork.** Alice installs the browser while she can still reach the internet. Then her network is locked to your app and the services it uses, and only then is she checkpointed. Bob, forked from that, starts with the browser and the lock already in place. He never had a way out to lose.

## What it's like to have him

You sit at his desk. On the left there's Bob, and you can talk to him.

> **You:** Go to Helpdesk now
> **Bob:** I'm off to Helpdesk. Give me about a minute and a half, you can watch while I'm there.

You see both screens while he works, Alice's and his. When he's back he tells you what happened. On the right is his latest note, your apps, the picture that proves he got in, and the fix for whatever your app is built with.

- **Give him an app.** Paste the address and serve a short code at `/.well-known/nosybob.txt`, so he knows it's yours. Take the file down and he stops coming.
- **He goes every night.** Fly wakes the Sprite, he does his rounds, it goes back to sleep.
- **He does the paperwork.** He opens a GitHub issue when he gets in, stays quiet while nothing changes, and closes it himself once he can't get in any more.
- **Send him after a deploy.** Two lines of curl in your CI. The build fails if he gets in.
- **Talk to him.** Press the mic on his desk and just say it. Deepgram writes down what you said, and he answers out loud.
- **Tell him things.** "Keep it short." "Pinboard launches on Friday." He keeps it in mind when he writes to you.
- **"That's on purpose."** If something is meant to be public, press that and he stops complaining about that one door. Only a person can press it. He can't let himself off.

## Where the AI is, and where it isn't

Alice hides a random word in a private note. If that word turns up in anything the app sends to Bob, he got in. Code checks it, letter by letter. No AI gets a say in the result.

The AI does the parts that need one:

- **It talks.** Plain orders like "visit Pinboard" are understood by code. Anything else goes to a model that can only act through a few tools: look up an app, search his memory, go on a visit, write something down.
- **It writes the morning note.** Code collects the facts, the model puts them in his words, and code reads the result again. If it left out a leak, made up a number or called something safe, it hears why and gets one more go. After that you get the plain version.
- **It asks the way.** If the choice is between "I'm new" and "Back again" and the rules can't work out which one makes an account, the model gets the labels on the buttons and picks one. It never sees the word.

## Can Bob be pointed at an app you don't own?

No. He only goes where he's invited.

- **You prove the app is yours, every time.** He looks for your code at `/.well-known/nosybob.txt` before every visit, not just the first. Take the file down and he stops coming. After two nights without it, he forgets the app.
- **Only public https addresses.** Never an internal name, a private network or a cloud metadata address. The name is looked up before he goes.
- **He does what any new user could, and nothing more.** He signs up, saves a note, then tries the pages and requests Alice's own visit produced, and the download or export links she's shown. He never guesses addresses or counts through ids. He won't press anything that deletes, pays, buys, invites or logs out.
- **The computers that open your app hold nothing.** They can reach your app and the services it uses, nothing else, and they have no connector access. If your app tried to trick his browser, there's nothing there to steal.
- **A few visits a day.** Each visitor gets three live runs a day, and sixty between everybody.
- **He keeps very little.** Never what a note said, and never anyone's ids. Pictures of apps that aren't his practice apps are deleted from his Sprite after a day, and the copy you keep is the one in your own Box. The inboxes and computers are deleted after every visit. Lessons learned on a stranger's app are never kept.

The full list, with where each one lives in the code: [SAFETY.md](SAFETY.md).

## He learns

Helpdesk has odd buttons. It used to cost four questions to the AI every night, two for Alice and two for Bob. Now Alice asks once, and when it has worked she writes it down: *to create a new account, press "I'm new"*. Bob is right behind her, looks it up and walks in. The next night nobody asks at all.

| Helpdesk | Asked the AI | Remembered |
|---|---|---|
| First night | 1 | 1 |
| Every night after | 0 | 2 |

Those numbers are from the test in `test/ground.test.js`. The live ones are on his desk, under Helpdesk.

That lives in Pinecone. One index, five shelves (namespaces): tricks for finding buttons, past visits, fixes by stack, shapes of leaks, and things you told him. Every search ranks the shelf twice, by the exact words (full text) and by the meaning (integrated embedding), and Pinecone fuses the two rankings in one request. A button label needs the exact words. "Someone read another person's thing by its id" needs the meaning. You can search all of it from the desk, and it shows where each memory came in both rankings.

Alice's and Bob's own computers can only reach the app they're visiting, so the home Sprite writes their notes down for them.

## How a visit works

```mermaid
sequenceDiagram
  participant Home as Bob's home Sprite
  participant A as Alice's Sprite
  participant B as Bob's Sprite
  participant App as Your app
  Home->>A: make it, install Chromium
  Home->>A: open your front page once, note the hosts it uses
  Home->>A: lock its network to your app and those, save a checkpoint
  Home->>B: fork Bob from that checkpoint
  A->>App: sign up, save a private note with a random word
  B->>App: sign up as himself, then try her link, her id and her requests
  B->>App: the same again with no account at all
  Note over Home: plain code looks for the word in everything the app sent back
  Home->>Home: verdict, morning note, memory, GitHub issue, Box case file
  Home->>A: delete
  Home->>B: delete
```

1. Alice gets a new Sprite. It installs Chromium and opens your front page once to see which other hosts it uses (a Supabase project, a sign-in service, a CDN). Then its network is locked so it can only reach your app and those.
2. Bob's Sprite is forked from Alice's checkpoint before she does anything. They start identical and share nothing after.
3. Alice signs up, with a code from her own inbox if the app asks for one. She saves a private note with a random word in it and checks she can read it back. Bob does the same with his own.
4. Bob tries her link, her id, every request her page made and any download link she was shown, signed in as himself. Then somebody with no account tries the same. Her own sign-in is never replayed.
5. Every check is `leaked`, `held` or `unfinished`. If he gets stuck it's unfinished, never a pass. He'll never say your app is safe, only that he couldn't get in this time.
6. Both Sprites are deleted.

## Apps he has never seen

His practice apps are mine, so they can't prove much. So a separate AI agent that was never shown Bob's code wrote ten small apps of its own, a journal, a to-do list, an expense tracker, a habit tracker and so on, built in different ways. Five leak in a mistake real apps make, five are done properly. It wrote the answer key and checked every app against it with its own tester. Bob ran with the AI switched off, and the key was only opened after every visit was over.

| | First run, blind | After fixing what it showed |
|---|---|---|
| Leaky apps caught | 3 of 5 | 5 of 5 |
| Called a leak where there wasn't one | 0 | 0 |
| Safe apps he rightly couldn't get into | 4 of 5 | 5 of 5 |
| Got stuck (never counted as a pass) | 3 | 0 |

The first run got stuck on sign-up buttons called "Make an account" and "Start tracking", and on an app that lists only titles. One leak was in a "Download all my notes" link, which he didn't try at first. The fixes are general, the four practice apps still behave, and every app, the key and the results are in [`blind/`](blind/RESULTS.md). `node blind/run.js` runs it again.

## His practice apps

Four small apps, each built a different way, that nobody explained to him.

| App | Built how | What Bob should find |
|---|---|---|
| Dear Diary | Loads its pages with a script, numbered addresses | A leak, for Bob and for a stranger |
| Pinboard | Server-made pages, numbered pins | A leak, a stranger can guess the number |
| Vault | Done properly, owner checks and unguessable addresses | Nothing. This one proves he doesn't make things up |
| Helpdesk | Odd button names ("I'm new", "Raise one", "File it") | A leak in a list, once he has worked out the way in |

## Connectors

All keys stay with Fly. The Sprite only ever calls the connector gateway. Every one of these is optional.

- **Pinecone**: his memory
- **Nous Research** (custom API connector): the model he talks with
- **GitHub**: his issues
- **AgentMail**: a real inbox each for Alice and Bob, made for one visit and deleted after it. If your app emails a code or a link before it lets anybody in, plain code finds it in the email and uses it. The email never goes to an AI and the code is never written down. The free plan's three inboxes are enough, he needs two at a time
- **Box**: a case file for every app. Inside a "Nosy Bob" folder each app gets its own folder, and every visit files a plain report (what was tried, what happened, the fix, and a SHA-256 of all of it) plus the picture that proves it when he got in. Bob deletes pictures of your app from his own Sprite after a day, so your Box keeps the copy. The desk links each app to its folder. If Box is unreachable the reports wait and go up later
- **Deepgram**: his ears and his voice. Press the mic on his desk and talk: Deepgram's speech recognition writes it down (listening out for the names of your apps), and when you spoke, he answers out loud. `node up.js` checks both ways for real: he says a sentence, listens to his own recording, and has to hear it back

## Get your own

You need Node 22+, the `fly` command signed in, and Sprites 2 turned on in your organization. A visit uses three Sprites at once: his home, Alice's and Bob's.

```
git clone https://github.com/miracle352/nosybob
cd nosybob
node up.js --org your-org --owner "Your name"
node up.js desk
```

The first command makes the Sprite, starts everything and sends him round his practice apps. The second opens your private desk with a ticket that works once. Add connectors on your Fly dashboard, give them access to the Sprite, and run `node up.js` again.

If you want issues for the practice apps too, add `--repo you/some-repo`. Your own apps only get issues in a repo you name for each one.

```
node up.js quick    # send new code up without sending him round
node up.js fixed    # close the hole in the practice diary, watch him close his issue
node up.js leaky    # open it again
npm install         # only for the two below
node demo/site.js   # the whole thing on your laptop, no keys. Set CHROME to where your Chrome is
npm test
```

## Limits

- CAPTCHAs and Google-only sign-in stop him, and he says so. So does an emailed link that goes to another site, because his computer can only reach your app and the services it uses.
- If your app keeps its data on another host, the lock lets it through when your front page calls it or names it in its scripts. Supabase, Firebase, Convex, Appwrite, Clerk, Cognito and a few others are recognised in scripts. A backend nobody can see from the front page stays locked out, and the visit says so instead of passing.
- A visit takes about 80 seconds, and 45 of those are setting up two browsers.
- He knows the "someone else can read it" kind of bug. He doesn't look for others.
- Besides his practice apps, he has been round ten apps written blind by another agent (above). Apps written by other people are next.
- Pictures of apps that aren't his practice apps are deleted after a day.

## Credits

Built by [Miracle](https://x.com/ThePythonBoy352) for Fly.io Hack-mas 2026. MIT licence, see [LICENSE](LICENSE).

Bob is played by Buster Keaton in *Sherlock Jr.* (1924), which is in the US public domain. Keaton has nothing to do with this project. The film is printed as fingerprint ridges in the browser by a small shader, `site/files/film.js`. Fonts are open licence, from Fontsource.
