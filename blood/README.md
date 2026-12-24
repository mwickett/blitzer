# Blitzer in Blood

A rewrite of Blitzer in [Blood](https://github.com/anomalyco/blood), growing beside the Next.js app. It reads and writes the same Postgres schema, and the migrations stay in `../src/server/db/migrations`.

| Package | What it holds |
| --- | --- |
| `rules` | Scoring, round checks, standings, the score pad's behaviour, player colours. No I/O, shared by server and browser. |
| `pad` | The score pad compiled to WebAssembly. `assets/app.js` only passes it key presses and draws the result. |
| `app` | The server: pages, score writes, Clerk sessions, and the MCP server agents use. |

The words of the home page, the guide and the policies are plain HTML in `assets/pages`, read once at startup. A new guide page is a file there and an entry in `topics` in `app/guide.blood`.

## Run it

Install Blood 0.0.22. Building the score pad also needs `wasm-ld`, which comes with LLVM's `lld`. Then:

```sh
blood pkg fetch
blood build pad --target wasm32-unknown-unknown --emit cdylib -o dist/pad.wasm
blood build app -o dist/blitzer
DATABASE_URL=postgres://... BLITZER_ACCOUNTS=local ./dist/blitzer
```

`BLITZER_ACCOUNTS=local` trusts an unsigned `__session=<clerk id>:<circle id>` cookie and only listens on this machine. Without it the server checks Clerk sessions and needs `CLERK_JWT_KEY` (the PEM public key), `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` and `BLITZER_ORIGIN`. Sign-in uses Clerk's hosted page for that instance unless `BLITZER_SIGN_IN_URL` names another. `CLERK_WEBHOOK_SIGNING_SECRET` turns on `/api/webhooks`, and `RESEND_API_KEY` turns on email. Stories, recaps and Insights need `OPENAI_API_KEY` and `NEXT_PUBLIC_POSTHOG_KEY`, and show only for players with the `llm-features` flag. `OPENAI_BASE_URL` and `NEXT_PUBLIC_POSTHOG_HOST` can point at stand-ins, over plain HTTP with local accounts. It listens on this machine unless `BLITZER_LISTEN=all`.

A `DATABASE_URL` for Neon's pooler, with `-pooler.` in its host, turns off prepared statements, which a transaction pooler loses.

Photos need `BLOB_READ_WRITE_TOKEN`, from a public Vercel Blob store. `VERCEL_BLOB_API_URL` can point at a stand-in.

`NEXT_PUBLIC_POSTHOG_KEY` also turns on analytics, and `SENTRY_DSN` turns on error reports. Both are off without them. Pages send theirs to `/seen` on this server, which keeps only the events and properties listed in `app/reports.blood`, takes join tokens and queries out of addresses, and decides from the session who it was. `VERCEL_ENV` says where a report came from, and is `development` when it isn't set.

Agents connect to `/mcp` with a Clerk access token issued for that address, which is `BLITZER_ORIGIN` and `/mcp` unless `MCP_RESOURCE_URL` says otherwise. With local accounts the token is just a Clerk id.

`./test.sh app` runs the server's tests against a throwaway Postgres. `blood test rules` and `blood test pad` need no database.

## Before this could replace the live app

- Upstream calls Blood pre-alpha and not for production. Its TLS and cryptography are unaudited, and this server uses them to reach Clerk and to check sessions.
- Clerk session renewal (`app/renew.blood` and `renew` in `assets/app.js`) works against a Clerk development instance in Chrome. Safari, an active Circle, webhooks and a live instance are still to be tried.
- Email is written and tested against a stand-in only. No real message has been sent. Mail waiting in memory is lost if the server crashes, though not when it is stopped normally.
- Up to 24 pages are made at once (`app/serve.blood`), so 24 slow queries or stories would hold up everyone else.
- Stories, recaps and Insights are tested against a stand-in for OpenAI and PostHog, not the real services. Insights shows each answer when it is complete, where the current app shows it as it is written.
- The MCP server's token checks are tested against a stand-in for Clerk, and no real agent has connected. Its tools say the same sentences and numbers as the current app's, but give dates as days and name some fields differently, mostly in Year in Blitz. Clerk's tool-use reports and feedback tool are not ported.
- Win odds stay within 1 point of the current app's when only tonight's rounds count, in 5 made-up games. With past games they were up to 5 points apart in 7, because these use how much each player's past rounds really varied, where the current app estimates it.
- Photos, analytics and error reports are tested against stand-ins for Vercel Blob, PostHog and Sentry, not the real services.
- Analytics keep the current app's event names, but record only the pages and actions listed in `app/reports.blood`. There are no session replays, automatic click capture, performance traces or countries.
- Switching Circle and accepting an invitation are tested against a stand-in for Clerk only.
- Pictures for sharing are drawn in the browser from numbers in the page. A game's link has its own title and description, but every link shows the same picture, where the current app draws one for each game.
- `/stats` replaces the current app's customisable dashboard. Players choose their own colour and deck on their account page, but can't yet choose them for guests or anyone else when setting up a game.
