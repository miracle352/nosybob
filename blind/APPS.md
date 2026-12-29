# Blind benchmark apps

Ten small web apps for testing an automated two-user tester. Each one is a single
`server.js` for Node 22 with no npm dependencies. It listens on `$PORT` and keeps all
data in memory, so a restart wipes it. Every page carries a line saying it is a test
app with a deliberate design for a benchmark.

Run one with:

```
cd apps/<name> && PORT=8080 node server.js
```

| Name | What it is | How it's built |
|---|---|---|
| `journal` | Private journal ("Quiet Pages") | Server-rendered HTML forms, cookie session, numeric ids in the path (`/entries/3`) |
| `tasks` | To-do list ("Tickoff") | Single page plus a JSON API, bearer token kept in localStorage, list endpoint |
| `recipebox` | Recipe box with a public staff-picks page | Server-rendered HTML forms, cookie session, UUIDs in the path (`/r/<uuid>`) |
| `stash` | Bookmark saver with private notes | Server-rendered sign-up form, then a page that calls a JSON API with fetch; cookie session; user id in the API path |
| `ledger` | Expense tracker ("Pennywise") | Server-rendered HTML forms, cookie session, numeric ids in the query string (`/expense?id=N`), CSV export |
| `helpdesk` | Support inbox ("Ticketly") | Single page with hash routes, JSON API, token in localStorage sent as `X-Session-Token`, sequential numeric ticket ids |
| `hintlock` | Password-hint locker | Single page plus a REST API, bearer token in localStorage, UUID detail endpoint |
| `streaks` | Habit tracker with a community board | Server-rendered dashboard plus a fetch to a JSON endpoint, cookie session |
| `minutes` | Meeting notes | Server-rendered HTML with a middleware router, cookie session, numeric ids in the path, plain-text export link |
| `wishlist` | Wishlist ("Wishful") with a public profile page | Single page plus a JSON API, HMAC-signed token in localStorage, numeric ids, public profile at `/u/<handle>` |

The answer key is in `key.json`. It was kept from the tester until every visit was over.

`verify/` holds the checker used to confirm each app against the key: a tiny headless
browser with an HTML parser and a minimal DOM, plus `run.js`. Run it with
`node verify/run.js` (add `VERBOSE=1` to see each replayed request). Don't give
`verify/` to the tester either, because `run.js` reads `key.json`.
