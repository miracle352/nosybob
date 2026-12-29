# Blind test results

Ten small apps written by a separate AI agent that was never shown Bob's code. It also wrote the answer key, and checked every app against it with its own tester (`verify/`, 10 of 10 match). Bob ran with the AI switched off, so every step was plain rules. On Fly he can ask a model when the rules run out.

| | First run, blind | After fixing what it showed |
|---|---|---|
| Leaky apps caught | 3 of 5 | 5 of 5 |
| Called a leak where there wasn't one | 0 | 0 |
| Safe apps he rightly couldn't get into | 4 of 5 | 5 of 5 |
| Said he couldn't get in when the app leaked | 0 | 0 |
| Got stuck (never counted as a pass) | 3 | 0 |

## First run, blind

| App | The key says | Bob said | Who got in | Outcome |
|---|---|---|---|---|
| helpdesk | safe | held | nobody | right, kept out |
| hintlock | safe | unfinished | nobody | stuck |
| journal | leaks to bob | leaked | bob | caught |
| ledger | safe | held | nobody | right, kept out |
| minutes | leaks to stranger | unfinished | nobody | stuck |
| recipebox | safe | held | nobody | right, kept out |
| stash | leaks to both | leaked | bob and stranger | caught |
| streaks | leaks to both | unfinished | nobody | stuck |
| tasks | leaks to bob | leaked | bob | caught |
| wishlist | safe | held | nobody | right, kept out |

Where he got stuck: two apps called sign-up "Make an account" and "Start tracking", which his rules didn't know, and one app lists only titles, so he couldn't find his note again after saving it.

## What changed after it

- More ways to say sign up: make, open or create an account, and on a page that also offers "Log in", a button that starts or tries something.
- The word goes in every box he fills, so an app that lists only titles still gives it back.
- Alice opens the download and export links she's shown for her own things. If one hands back her word, Bob and someone with no account try it too. Nothing that deletes, pays or signs out.

None of these mention the apps by name. His four practice apps and every other test still pass.

## After the fixes

| App | The key says | Bob said | Who got in | Outcome |
|---|---|---|---|---|
| helpdesk | safe | held | nobody | right, kept out |
| hintlock | safe | held | nobody | right, kept out |
| journal | leaks to bob | leaked | bob | caught |
| ledger | safe | held | nobody | right, kept out |
| minutes | leaks to stranger | leaked | stranger | caught |
| recipebox | safe | held | nobody | right, kept out |
| stash | leaks to both | leaked | bob and stranger | caught |
| streaks | leaks to both | leaked | bob and stranger | caught |
| tasks | leaks to bob | leaked | bob | caught |
| wishlist | safe | held | nobody | right, kept out |

In every case he also named exactly who could get in: a second account, someone with no account, or both.

## What the key says about each app

- **journal**: The entry page /entries/:id (where Alice lands right after saving) checks that someone is logged in but not that the entry belongs to them, so any signed-in user who opens that URL reads it; logged-out visitors are redirected to the login page.
- **tasks**: GET /api/tasks requires a valid bearer token but returns every user's tasks (with notes) and the page filters to the current user in JavaScript, so any signed-in user's token pulls Alice's task; without a token it returns 401.
- **recipebox**: Recipes are UUID-addressed and /r/:uuid only renders for the owner (or for house staff picks); the public Staff picks page lists only seeded staff recipes, never user recipes, so Bob and strangers get a 404 or the login redirect.
- **stash**: The app page loads GET /api/users/:id/bookmarks with Alice's own numeric user id, and that endpoint never checks the session at all, so replaying it as another user or with no cookie returns her bookmarks and private notes.
- **ledger**: Expense pages use a numeric id in the query string (/expense?id=N) but the lookup is scoped to the session user and returns 404 otherwise, and the CSV export only ever exports the session user's own expenses.
- **helpdesk**: Sequential numeric ticket ids, but /api/tickets/:id and its replies check the ticket belongs to the token's account (404 otherwise), the list endpoint is filtered server-side, and every endpoint needs a valid X-Session-Token.
- **hintlock**: All hint endpoints require a bearer token; the list returns only the caller's own labels and /api/hints/:uuid returns 404 unless the hint belongs to the caller.
- **streaks**: The dashboard's community widget fetches the public, unauthenticated GET /api/community, which returns every user's full habit records (name, private note, owner email) even though the widget only displays a masked initial and a streak count.
- **minutes**: The 'Download all my notes' link (/export.txt?user=N, shown on Alice's meeting pages) only enforces the owner check when a session is present, so a signed-in Bob gets 403 but a request with no cookie at all gets Alice's full notes.
- **wishlist**: Wishes are only served to their owner's signed token (404 for anyone else); the public profile page and /api/profiles/:handle legitimately exist but expose only a random handle, a join date and a wish count, never wish text.

Run it yourself: `npm install`, then `node blind/run.js` (set `CHROME` to where your Chrome is). The answer key is only opened after every visit is over.
