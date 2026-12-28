# Analytics events

Every PostHog product event Blitzer sends, where it fires, and what it carries. Add new events here when you add them.

## Rules

- Event names are `snake_case`. New properties are `snake_case` too; a few older server events still use camelCase properties (noted below) and are left as-is so existing PostHog insights keep working.
- No names, emails, IP addresses, join tokens, email subjects, or chat contents in properties. IDs (`game_id`), counts, categories, and durations are fine.
- Analytics never blocks or fails a user action. Client calls are wrapped in `try`/`catch`; server events go through `captureServerEvent` (`src/server/telemetry.ts`), which delivers inside Next's `after` lifetime.
- Pageviews are sent by `PostHogPageView` with sanitized URLs; see the README for identity handling.
- Previews and local servers send to the production project too. Every event carries `environment` (`production`, `preview`, `development`): server events from `VERCEL_ENV` in `captureServerEvent`, browser events from a super property set from `NEXT_PUBLIC_VERCEL_ENV`. Filter insights to `environment = production`.
- Name a game's id `game_id`. `create_game` and `clone_game` also keep their older camelCase ids for existing insights.

## Scoring flow (client)

| Event | Fires when | Properties |
| --- | --- | --- |
| `scoring_round_submitted` | A new round saves | `game_id`, `round_number`, `player_count`, `entry_duration_ms`, `entry_mode` (`cards`, or `total` for "Do math" round totals) |
| `scoring_round_edited` | An edit to a saved round saves | same as above |
| `scoring_round_edit_cancelled` | The user backs out of editing a saved round | `game_id`, `round_number`, `had_conflict` |
| `scoring_round_conflict` | The server rejects a save as stale or conflicting | `game_id`, `round_number`, `is_edit`, `reason` (`round_conflict`, `stale_round`, `game_finished`) |
| `scoring_enter_next_round` | "Enter round N" is tapped between rounds | `round_number` |
| `scoring_graph_viewed` | A graph card comes into view, by swiping or by tapping its tab, once per card per screen visit (the first card is visible by default and not counted) | `graph` (`score_progression`, `hot_cold`, `round_mvps`, `blitz_pile`, `win_probability`), `position`, `context` (`between_rounds`, `game_over`) |
| `scoring_show_math_toggled` | "Show the math" / "Hide the math" is tapped under the round table | `enabled` |
| `game_over_rematch` | "Play again" is tapped on the finished screen | `player_count` |
| `game_over_back_to_games` | "Back to games" is tapped on the finished screen | none |
| `home_same_table_again` | "Same table again" is tapped on Home, which seats the last finished game's players in a new game | `player_count` |
| `similar_guest_name_warned` | On the pickup setup screen, signed in or out, a guest's name looks like the host's own, so the "Is this you?" hint shows. Counted once per guest row, when the host leaves the name field; a name corrected before that is not counted | none |
| `game_result_shared` | "Share result" on a finished game shares or copies it (closing the share sheet is not counted) | `game_id`, `method` (`image` for the recap picture, `link`, `copy`) |
| `game_over_guest_invite` | A guest invite is shared or copied from the finished screen (closing the share sheet is not counted) | `method` (`share`, `copy`), `guest_count` |
| `year_in_blitz_shared` | "Share your year" or "Share the Circle's year" shares or saves the year's picture (closing the share sheet is not counted) | `scope` (`player`, `circle`), `year`, `method` (`image` through the share sheet, `download` where the device can't share files) |

`entry_duration_ms` runs from the first value typed into the draft to the successful save, so it measures entry effort rather than how long the round took to play. It is `null` when a save happens without any typing (for example, resubmitting an unchanged edit).

## Signed-out games (client)

A visitor can score a whole game on `/games/new` without an account. It stays in the browser, so these are the only record of it until `signed_out_game_claimed`. The `scoring_*` events above fire too, with the id the game keeps once it is saved. Session replays and autocapture skip the scoring screens of these games, the player list on their setup screen, and the "save it to your account?" screen (`ph-no-capture`), because the names and scores are only on the phone; use the events below instead.

| Event | Fires when | Properties |
| --- | --- | --- |
| `signed_out_game_started` | "Start game" or "Play again" starts a game without an account | `player_count`, `win_threshold` |
| `signed_out_round_recorded` | A new round is kept on the phone | `round_number`, `player_count`, `entry_mode` |
| `signed_out_game_finished` | A round finishes the game | `round_count`, `player_count` |
| `signed_out_save_tapped` | An offer to save the game is tapped, which opens sign-up | `placement` (`between_rounds`, `game_over`, `setup`), `round_count` |

## Game lifecycle (server)

| Event | Fires when | Properties |
| --- | --- | --- |
| `create_game` | A Circle game is created | `game_id`, `gameId`, `playerCount`, `guestPlayerCount` (camelCase kept for history), `win_threshold`, `returning_guest_count` (guests seated from an earlier game rather than typed in), `deck_count`, `source` (`app`, or `mcp` when an agent started it; events before Dec 2026 have no `source` from the app) |
| `clone_game` | A rematch creates a new game, from "Play again" on a finished game or "Same table again" on Home | `game_id` (the new game), `original_game_id`, and the older `originalGameId`, `newGameId` |
| `game_note_saved` | A player saves or clears a game's note | `game_id`, `has_note` (the note text is never sent) |
| `game_tag_saved` | A player sets, changes or removes a game's tag | `game_id`, `has_tag` (the tag text is never sent) |
| `set_preferred_deck` | A player saves or clears their default deck | `deck` (a deck id, or null) |
| `set_accent_color` | The creator picks their own colour under "Colours and decks" on the new game screen and leaves "Keep my changes" ticked | `color` (a palette hex) |
| `round_recorded` | A new round is saved, from the scoring screen or over MCP (server; retries that change nothing aren't counted) | `game_id`, `game_kind` (`circle`, `pickup`), `round_number`, `player_count`, `entry_mode` (`cards`, `total`), `source` (`app`, `mcp`) |
| `round_corrected` | A saved round is changed, from the scoring screen or over MCP (server) | same as `round_recorded` |
| `update_game_as_finished` | A round save completes the game | `game_id`, `game_kind`, `source` (who saved the final round), `round_count`, `player_count`, `guest_count`, `duration_minutes` (from the game's start) |
| `game_reopened_after_edit` | An edit drops the leader back under the threshold | `game_id`, `game_kind`, `source`, `round_count` |
| `signed_out_game_claimed` | A game scored without an account is saved to one after signing up or in. Its earlier rounds don't fire `round_recorded` or `update_game_as_finished`; rounds added after it do | `game_id`, `player_count`, `round_count`, `is_finished` |
| `create_pickup_game` / `create_pickup_game_rejected` | A pickup lobby is created, or creation is refused | `game_id`, `guest_player_count`, `win_threshold` / `reason` |
| `join_pickup_game` / `join_pickup_game_rejected` | A player joins a lobby, or the join is refused | `game_id` / `reason`, optional `game_id` |
| `start_pickup_game` / `start_pickup_game_rejected` | The host starts a lobby, or the start is refused | `game_id` / `reason`, `game_id` |

## Preferences and dashboard (server)

| Event | Fires when | Properties |
| --- | --- | --- |
| `score_entry_mode_changed` | A player switches between "Cards + Blitz" and "Round totals" entry | `entry_mode` (`cards`, `total`) |
| `dashboard_customized` / `dashboard_reset` | A user saves or resets their dashboard card layout | `visible_cards`, `hidden_cards` |

## Key-moment photos (server)

| Event | Fires when | Properties |
| --- | --- | --- |
| `key_moment_uploaded` | A player saves a photo to a game | `game_id`, `has_caption`, `has_round`, `size_kb` |
| `key_moment_deleted` | The uploader removes their photo | `game_id` |

## MCP server (server)

| Event | Fires when | Properties |
| --- | --- | --- |
| `mcp_tool_called` | An agent calls a Blitzer MCP tool with a valid token | `tool`, `ok`, `error_kind` (`refused` when Blitzer said no, such as a wrong round number; `failed` for an unexpected error), `duration_ms`, `client` (`claude`, `chatgpt`, `other`, `unknown`), `client_name` (the client's short product name from its MCP handshake or User-Agent, such as `claude-ai` or `openai-mcp/1.0.0`), `oauth_client_id` (the Clerk OAuth client), `game_id` and `round_number` when the call named or returned them |

Rounds saved through MCP fire `round_recorded`, `round_corrected`, `update_game_as_finished` and `game_reopened_after_edit` with `source` `mcp`; the browser's `scoring_*` events don't fire.

## Account (server)

| Event | Fires when | Properties |
| --- | --- | --- |
| `user_signed_up` | Clerk reports a new account (the `user.created` webhook), whichever way it signed up | none. The event id is fixed per account, so a redelivered webhook doesn't count twice |
| `delete_account` | A player deletes their account from the Delete account page | `anonymized` |

## Email and LLM (server)

| Event | Fires when | Properties |
| --- | --- | --- |
| `email_send_success`, `email_send_failed`, `email_retry_attempt`, `email_rate_limit_hit` | Provider delivery outcomes in `src/server/email.ts` | `emailType`, `recipientCount`, attempt counters, `errorName`, `reason` |
| `email_batch_completed` | The game-complete email batch finishes | `game_id`, `recipient_count`, `failed_count` |
| `llm_error` | An AI feature fails: chat, game story, emailed or personal story, round recap | `error_type`; `feature` outside chat (`game_story`, `game_email`, `game_email_personal`, `round_recap`) |
| `story_prompt_saved` / `story_prompt_cleared` | A player saves or clears their personal story style on Insights | none (the style text stays out of analytics) |

LLM generations are traced separately by `@posthog/ai` in privacy mode.

## Marketing (client)

| Event | Fires when | Properties |
| --- | --- | --- |
| `marketing_cta_clicked` | A call to action is clicked on a marketing page, or on the card signed-out viewers see under a game | `section` (`hero`, `final_cta`, `guide_footer`; `shared_game` under a shared game; `guest_invite` when a guest opens their post-game invite), `destination` (a path, or `sign-up`) |

## Printables and the score calculator

| Event | Fires when | Properties |
| --- | --- | --- |
| `printable_print_clicked` | A print button on the printable score sheet page is clicked (client; printing from the browser's own menu is not counted) | `printable` (`score_sheet`, `box_cards`) |
| `score_calculator_used` | The score calculator works out its first round score on a page view (client) | `player_count` |
| `start_link_opened` | A signed-in player opens `/start`, the address in the printables' code, and goes straight to a new game (server) | none |

Signed-out visitors to `/start` are counted by its pageviews, and its buttons send `marketing_cta_clicked` with `section` `start_page`. The calculator's Start a game button uses `section` `score_calculator`.

## Answering common questions

- **How do games played through Claude or ChatGPT go?** `mcp_tool_called` by `client` and `tool`; `round_recorded` and `round_corrected` by `source`; `update_game_as_finished` by `source` with `round_count` and `duration_minutes`. A game started over MCP is `create_game` with `source` `mcp`; one that never reaches `update_game_as_finished` was abandoned. Follow one game with `game_id`.
- **How many rounds are played?** `round_recorded` (server) counts every saved round. `scoring_round_submitted` (browser) is lost when a browser blocks analytics, so use it for entry timing, not counts.

- **How often are rounds corrected?** `round_corrected` against `round_recorded`, by `source`; in the browser, `scoring_round_edited` against `scoring_round_submitted`; `scoring_round_edit_cancelled` shows edits opened and abandoned.
- **Which graphs do people look at?** `scoring_graph_viewed` by `graph` and `context`.
- **Is score entry smooth?** Median `entry_duration_ms` on `scoring_round_submitted`, broken down by `player_count`.
- **Does anyone want the score breakdown?** `scoring_show_math_toggled` with `enabled: true`.
- **How many rounds skip the card breakdown?** `scoring_round_submitted` by `entry_mode`; `score_entry_mode_changed` shows who switched.
- **Do people change their colour?** `set_accent_color` against `create_game`. Everyone gets a colour without asking, so this counts creators who chose a different one for themselves.
- **Is the repeat night one tap?** `home_same_table_again` and `game_over_rematch` against `create_game`; `returning_guest_count` on `create_game` shows guests seated without retyping.
- **Do games get abandoned?** `create_game` and `start_pickup_game` that never reach `update_game_as_finished` for the same `game_id`.
- **Do the printed sheets and cards get used?** Pageviews of `/start` plus `start_link_opened` count the code being scanned; `printable_print_clicked` by `printable` shows what gets printed.
- **How often do two devices collide?** `scoring_round_conflict` by `reason`.
- **Where do new accounts come from?** `user_signed_up` counts them. For the source, run a funnel from `marketing_cta_clicked`, broken down by `section`, through `signed_out_game_started`, `signed_out_round_recorded` and `signed_out_save_tapped` to `user_signed_up` and `signed_out_game_claimed`. (Until January 2027 "Start a game" opened sign-up directly, with `destination` = `sign-up`.) The browser's earlier events join the new account when it identifies after sign-up. Pickup players who sign up to join show as `user_signed_up` followed by `join_pickup_game`. Sign-ups from the nav bar and on another device have no click before them.
