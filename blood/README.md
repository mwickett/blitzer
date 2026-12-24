# Blitzer in Blood

A rewrite of Blitzer in [Blood](https://github.com/anomalyco/blood), growing beside the Next.js app. It reads and writes the same Postgres schema, and the migrations stay in `../src/server/db/migrations`.

| Package | What it holds |
| --- | --- |
| `rules` | Scoring, round checks, standings, the score pad's behaviour, player colours. No I/O, shared by server and browser. |
| `pad` | The score pad compiled to WebAssembly. `assets/app.js` only passes it key presses and draws the result. |
| `app` | The server: pages, score writes, Clerk sessions. |

## Run it

Install Blood 0.0.22, then:

```sh
blood build pad --target wasm32-unknown-unknown --emit cdylib -o dist/pad.wasm
blood build app -o dist/blitzer
DATABASE_URL=postgres://... BLITZER_ACCOUNTS=local ./dist/blitzer
```

`BLITZER_ACCOUNTS=local` trusts an unsigned `__session=<clerk id>:<circle id>` cookie and only listens on this machine. Without it the server checks Clerk sessions and needs `CLERK_JWT_KEY` (the PEM public key), `CLERK_SECRET_KEY` and `BLITZER_ORIGIN`. It listens on this machine unless `BLITZER_LISTEN=all`.

`./test.sh app` runs the server's tests against a throwaway Postgres. `blood test rules` and `blood test pad` need no database.

## Before this could replace the live app

- Upstream calls Blood pre-alpha and not for production. Its TLS and cryptography are unaudited, and this server uses them to reach Clerk and to check sessions.
- Clerk session renewal is not built, so an expired session has to go back through sign-in.
- One thread answers every request, and a database query holds it. That is quick beside a local database and will not be beside a distant one.
- Someone who signs in for the first time has no account row until the webhook is ported, so they cannot join a lobby yet.
- Not ported: badges, Year in Blitz, Insights and AI stories, email, webhooks and account deletion, MCP, photos, notes and tags, forecasts, highlights, guides, dashboard customising, analytics and error reporting.
