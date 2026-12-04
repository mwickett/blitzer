# MCP server

Blitzer serves a [Model Context Protocol](https://modelcontextprotocol.io) endpoint at `/mcp` so an agent (Claude, including voice mode, or any MCP client) can act as the signed-in player: start a Circle game, record each round for the whole table, fix a round, and read standings.

## How it fits together

- `src/app/mcp/route.ts` mounts `mcp-handler` behind `withClerkMcpAuth` from `@clerk/mcp-tools/next`. Clerk is the OAuth authorization server; every request needs a Clerk OAuth access token whose audience is the resource URL and which carries the `profile` scope. Nothing is listed without a token (`discoverable: false`).
- `src/app/.well-known/oauth-protected-resource/mcp/route.ts` serves the RFC 9728 metadata that points clients at Clerk. `src/app/.well-known/oauth-authorization-server/route.ts` relays Clerk's metadata for older clients.
- `src/server/mcp/config.ts` picks the resource URL: `MCP_RESOURCE_URL`, else `NEXT_PUBLIC_APP_URL` + `/mcp`, else `https://www.blitzer.fun/mcp`.
- `src/server/mcp/tools.ts` holds the tool logic and `src/server/mcp/server.ts` registers it. Tools reuse the app's domain code: `createCircleGame` (shared with the setup screen's `createGame` action), `writeRound` (validation, game lock, completion) and `followUpRoundWrite` (completion emails and stories, shared with the scoring screen). Nothing about scoring is reimplemented.
- A token has no active Circle, so the caller's Circles come from Clerk (`getUserCircles`) on each call. A Circle game is readable and scorable when the caller is a member of its Circle, as in the app; a pickup game when the caller is a registered player and it has started. Any other game reads as "No game with that id."

## Tools

| Tool | Does |
| --- | --- |
| `list_circles` | You, your Circles, and each Circle's members |
| `start_game` | A Circle game from member names or ids plus guest names, optional `win_threshold` |
| `get_game` | Standings, round scores, `next_round` and a sentence to read aloud; without `game_id`, your latest started, unfinished game |
| `list_games` | Your recent games, newest first (up to 10) |
| `record_round` | One round for every player: `blitz_pile_left` + `cards_played`, or `round_total`. Requires `round_number`, so a retried call is a no-op instead of a second round |
| `correct_round` | Replaces a recorded round's scores. Takes the `round_revision` that `get_game` listed, so a stale or retried correction is refused instead of undoing a newer edit |

Players are named as the game lists them (case-insensitive) or by id. Rule failures (nobody blitzed, a missing player) come back as tool errors written to be read aloud.

Pickup games can't be created here, because the other players join from their own phones. Once a pickup game has started, its players can score it through MCP.

## Clerk setup (dashboard, per instance)

1. Agents > MCP servers > Add MCP server, with the exact endpoint URL (`https://www.blitzer.fun/mcp` in production, `http://localhost:3000/mcp` on a development instance). Adding the first server turns on the `aud` claim.
2. Allow public clients to connect, so MCP clients can register themselves (Client ID Metadata Documents, or dynamic client registration for older clients).
3. Make sure the `profile` scope is available to OAuth applications.
4. Run the dashboard's connection test for the hosted URL.

If the deployment's public URL differs from `NEXT_PUBLIC_APP_URL` + `/mcp`, set `MCP_RESOURCE_URL` to the URL registered in step 1.

## Trying it locally

Run `npm run dev` with a Clerk development instance that has `http://localhost:3000/mcp` registered, then connect MCP Inspector (`npx @modelcontextprotocol/inspector`) to `http://localhost:3000/mcp` and sign in when asked.
