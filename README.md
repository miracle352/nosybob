# Nosy Bob

**Your app works. For you.**

A personal agent for people who build apps. He lives on your Fly Sprite and he has one job: every night he signs up to your app as somebody else, tries to read what your first user saved, and leaves you a note about it in the morning.

Live: https://nosybob-home-b6vy6.sprites.app. Talk to him at [/desk](https://nosybob-home-b6vy6.sprites.app/desk).

## Why

Most of us test our apps alone. We sign up, save something, look at it, and it works. What we never check is whether a second person can see what the first one saved. That's the bug behind a lot of leaked data: the app checks that you're logged in, but not that the thing you asked for is yours.

You can't find it on your own, because you only have one pair of eyes and one account. Bob is the other one.

## What it's like to have him

You sit at his desk. On the left there's Bob, and you can talk to him.

> **You:** Go to Helpdesk now
> **Bob:** I'm off to Helpdesk. Give me about a minute and a half, you can watch while I'm there.

You see both screens while he works, Alice's and his. When he's back he tells you what happened. On the right is his latest note, your apps, the picture that proves he got in, and the fix for whatever your app is built with.

- **Give him an app.** Paste the address and serve a short code at `/.well-known/nosybob.txt`, so he knows it's yours. Take the file down and he stops coming.
- **He goes every night.** Fly wakes the Sprite, he does his rounds, it goes back to sleep.
- **He does the paperwork.** He opens a GitHub issue when he gets in, stays quiet while nothing changes, and closes it himself once he can't get in any more.
- **Send him after a deploy.** Two lines of curl in your CI. The build fails if he gets in.
- **Tell him things.** "Keep it short." "Pinboard launches on Friday." He keeps it in mind when he writes to you.
- **"That's on purpose."** If something is meant to be public, press that and he stops complaining about that one door. Only a person can press it. He can't let himself off.

## Where the AI is, and where it isn't

Alice hides a random word in a private note. If that word turns up in anything the app sends to Bob, he got in. Code checks it, letter by letter. No AI gets a say in the result.

The AI does the parts that need one:

- **It talks.** Plain orders like "visit Pinboard" are understood by code. Anything else goes to a model that can only act through a few tools: look up an app, search his memory, go on a visit, write something down.
- **It writes the morning note.** Code collects the facts, the model puts them in his words, and code reads the result again. If it left out a leak, made up a number or called something safe, it hears why and gets one more go. After that you get the plain version.
- **It asks the way.** If the choice is between "I'm new" and "Back again" and the rules can't work out which one makes an account, the model gets the labels on the buttons and picks one. It never sees the word.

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

1. Alice gets a new Sprite. It installs Chromium, then its network is locked so it can only reach your app.
2. Bob's Sprite is forked from Alice's checkpoint before she does anything. They start identical and share nothing after.
3. Alice signs up, with a code from her own inbox if the app asks for one. She saves a private note with a random word in it and checks she can read it back. Bob does the same with his own.
4. Bob tries her link, her id and every request her page made, signed in as himself. Then somebody with no account tries the same.
5. Every check is `leaked`, `held` or `unfinished`. If he gets stuck it's unfinished, never a pass. He'll never say your app is safe, only that he couldn't get in this time.
6. Both Sprites are deleted.

Sprite features used: checkpoints, forking, network policy, services with public URLs, automations and name-limited tokens.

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
- **Box**: a plain report of every visit, in a "Nosy Bob" folder. If Box is unreachable the reports wait and go up later
- **Deepgram**: his voice, when you ask him to read you the note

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
node demo/site.js   # the whole thing on your laptop, no keys. Set CHROME to where your Chrome is
npm test
```

## Limits

- CAPTCHAs and Google-only sign-in stop him, and he says so. So does an emailed link that goes to another site, because his computer can only reach your app.
- If your app keeps its data on another host (a Supabase project, say), his locked network can't reach it yet.
- A visit takes about 80 seconds, and 45 of those are setting up two browsers.
- He knows the "someone else can read it" kind of bug. He doesn't look for others.
- So far he has only been round apps I wrote. They're built in different ways on purpose, but they're still mine.
- Pictures of apps that aren't his practice apps are deleted after a day.

## Credits

Built by [Miracle](https://x.com/ThePythonBoy352) for Fly.io Hack-mas 2026.

Bob is played by Buster Keaton in *Sherlock Jr.* (1924), which is in the US public domain. Keaton has nothing to do with this project. The film is printed as fingerprint ridges in the browser by a small shader, `site/files/film.js`. Fonts are open licence, from Fontsource.
