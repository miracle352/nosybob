# Nosy Bob

**Your app works. For you.**

Live: https://nosybob-home-b6vy6.sprites.app

Most of us test our apps alone. We sign up, save something, look at it, and it works. What we never check is whether a second person can see what the first one saved. That's the bug behind a lot of leaked data: the app checks that you're logged in, but not that the thing you asked for is yours.

Nosy Bob checks it for you, every night. Two people, Alice and Bob, each get their own Fly Sprite with a real browser. They sign up to your app the way anyone would. Alice saves a private note with a random word in it. Bob, logged in as himself, tries to read it: her link, her id, and every request her page made. Then someone with no account tries the same.

If that word ever reaches Bob, he got in. No AI decides that. It's a plain string check, so there's no "the model thought it looked fine".

When an app starts leaking, Bob opens a GitHub issue. He stays quiet while nothing changes, and closes the issue himself once he can't get in any more.

## What it looks like

The site makes you Bob. Your cursor is his magnifying glass, and the first thing you find under it is Alice's private diary. Then it shows you how he does it, which is usually by changing one number in the address.

After that you can watch the last real run. On the left is what Alice's browser saw, on the right is what Bob's saw, and you can drag the bar to any moment of it. Her note gets circled on his screen when he finds it.

Bob is played by Buster Keaton in *Sherlock Jr.* (1924), a film about a very bad detective. The footage is real and nothing in it is generated. A small shader (`site/files/film.js`) prints it as fingerprint ridges in the browser, frame by frame. There are no libraries on the page.

Further down are his rounds. Every night Fly wakes the Sprite and Bob visits four apps I made for him to practise on. Nobody told him how any of them work:

| App | Built how | What Bob should find |
|---|---|---|
| Dear Diary | Loads notes with a script, numbered addresses | Leak, from Bob and from a logged-out stranger |
| Pinboard | Server-made pages, numbered pins | Leak, a stranger can guess the number |
| Vault | Done properly, owner checks and unguessable ids | Nothing. This one proves he doesn't cry wolf |
| Helpdesk | Odd button names ("I'm new", "Raise one", "File it") | Leak in a list, but only if his AI finds the way in |

Latest round on real Fly: Diary leaked, Pinboard leaked, Vault held, Helpdesk leaked after Bob asked his AI for directions 4 times. Issues #1 to #4 in this repo are his. He closed #1 himself after the diary was fixed, and opened #2 when the hole came back.

## How it works

- **Two Sprites per run.** Alice's Sprite installs Chromium, then its network is locked so it can only reach the app being tested. Bob's Sprite is forked from Alice's checkpoint before she does anything, so they start identical and share nothing after. Both are deleted at the end of every run.
- **Rules first, AI second.** Bob finds sign-up and save buttons with plain rules. Only when those run out does he ask a model for one move. The model sees button labels only, with any secret words hidden, and it never judges a result. In a normal run it isn't asked at all.
- **Honest results.** Every check is `leaked`, `held` or `unfinished`. If Bob gets stuck (an emailed code, a CAPTCHA, Google-only sign-in), the run is unfinished, never a pass. He never says an app is safe, only that what he tried didn't work.
- **Owner proof.** Bob only visits an app that serves a code from the site at `/.well-known/nosybob.txt`. Delete the file and he stops coming.

Sprite features used: checkpoints, forking, network policy, services, public URLs and automations (the nightly alarm).

## Connectors

All keys stay with Fly. The Sprite only ever calls the connector gateway.

- **Nous Research** (through a custom API connector): the model Bob asks when his rules get stuck
- **Pinecone**: Bob's memory of leaks. It stores the shape of each leak, never what the note said, and matches it to a fix
- **GitHub**: Bob's issues, opened and closed on his own
- **Box**: a plain report of every run, in a "Nosy Bob" folder. If Box is unreachable, reports wait and go up later
- **Deepgram**: Bob's voice, when he tells you what he found

## Limits

- He gets stuck on emailed codes, CAPTCHAs and Google-only sign-in, and he says so.
- A run takes about 80 seconds, and 45 of those are setting up two browsers. The site replays saved runs so nobody has to wait.
- If your app keeps its data on another host (a Supabase project, say), Bob's locked network can't reach it yet.
- He has only been tested on apps I wrote. They're built in different ways on purpose, but they're still mine.
- Pictures of other people's apps are deleted after a day.

## Run it

You need Node 22+, the `fly` command logged in, and a Sprite called `nosybob-home` with connectors set up for it.

```
node up.js          # put everything online and run Bob once
node up.js fixed    # close the hole in the practice diary, watch him close his issue
node up.js leaky    # open it again
npm test            # 52 tests, including real browser runs against the practice apps
```

`up.js` makes a Sprites token that only works on Sprites whose names start with `nb-`, so the site can make and delete Alice and Bob but can't touch anything else.

## Credits

Built by [Miracle](https://x.com/ThePythonBoy352) for Fly.io Hack-mas 2026.

*Sherlock Jr.* (1924) is in the US public domain. Buster Keaton has nothing to do with this project.
