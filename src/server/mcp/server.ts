import * as Sentry from "@sentry/nextjs";
import { z } from "zod";
import { clerkInstrumentServer, isClerkAuthInfo } from "@clerk/mcp-tools/next";
import type { McpServer } from "@modelcontextprotocol/server";
import posthogClient from "@/app/posthog";
import { captureServerEvent } from "@/server/telemetry";
import { describeMcpClient, describeMcpTarget } from "./analytics";
import { AccountDeactivatedError } from "@/server/users/deactivate";
import { GAME_RULES } from "@/lib/validation/gameRules";
import {
  ToolError,
  correctRound,
  getCircleSummary,
  getGame,
  getGameSituation,
  getHeadToHead,
  getMyStats,
  getMyBadges,
  getGameStory,
  getYearInBlitz,
  listCircles,
  listGames,
  recordRound,
  resolveMcpCaller,
  startGame,
  type McpCaller,
} from "./tools";

export const MCP_INSTRUCTIONS = `Blitzer keeps score for Dutch Blitz. You act as the signed-in player.
- One person enters every player's score for the round, as at the table.
- Call list_circles to learn the players, then start_game. Call get_game to see standings and the next round number.
- Each round, every player needs either blitz_pile_left plus cards_played, or a round_total, entered the same way for everyone. At least one player must have blitzed (0 left) and played at least 4 cards.
- Read the scores back to the players and get a yes before record_round. Use correct_round with the round's revision from get_game to fix a recorded round.
- Each result includes a summary sentence you can read aloud. Game results also carry commentary lines (who took the round, blitz runs, who could finish next); mention one when it's interesting.
- For questions about how someone is playing, use get_game_situation (this game), get_my_stats (form, style, bests), get_head_to_head (against one person) and get_circle_summary (standings, records, who's hot).
- get_my_badges says what's earned and what's close; get_game_story tells a finished game's story; get_year_in_blitz recaps a year for you or your Circle.`;

type ToolContext = {
  http?: {
    authInfo?: Parameters<typeof isClerkAuthInfo>[0];
    req?: Request;
  };
};

function textResult(value: unknown, isError = false) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    ...(isError ? { isError: true } : {}),
  };
}

/**
 * Runs a tool as the token's player. Refusals come back as readable tool
 * errors; anything unexpected is reported and answered generically.
 */
function asPlayerWith<I>(
  name: string,
  run: (caller: McpCaller, input: I) => Promise<unknown>,
  clientInfoName: () => string | undefined = () => undefined,
) {
  return async (input: I, ctx: ToolContext) => {
    const authInfo = ctx.http?.authInfo;
    if (!isClerkAuthInfo(authInfo))
      return textResult({ error: "Sign in to Blitzer first." }, true);
    const posthog = posthogClient();
    const clerkUserId = authInfo.extra.userId;
    const startedAt = Date.now();
    let ok = false;
    let errorKind: "refused" | "failed" | undefined;
    let result: unknown;
    try {
      const caller = await resolveMcpCaller(clerkUserId, posthog);
      result = await run(caller, input);
      ok = true;
      return textResult(result);
    } catch (error) {
      if (error instanceof ToolError || error instanceof AccountDeactivatedError) {
        errorKind = "refused";
        return textResult({ error: error.message }, true);
      }
      errorKind = "failed";
      console.error(`MCP tool ${name} failed`, error);
      Sentry.captureException(error, { tags: { mcp_tool: name } });
      return textResult(
        { error: "Something went wrong in Blitzer. Try again in a moment." },
        true,
      );
    } finally {
      captureServerEvent(posthog, {
        distinctId: clerkUserId,
        event: "mcp_tool_called",
        properties: {
          tool: name,
          ok,
          ...(errorKind ? { error_kind: errorKind } : {}),
          duration_ms: Date.now() - startedAt,
          ...describeMcpClient({
            clientInfoName: clientInfoName(),
            userAgent: ctx.http?.req?.headers.get("user-agent"),
          }),
          ...(authInfo.clientId ? { oauth_client_id: authInfo.clientId } : {}),
          ...describeMcpTarget(input, result),
        },
      });
    }
  };
}

const playerScore = z
  .object({
    player: z
      .string()
      .min(1)
      .describe("The player's name as listed in the game, or their player_id."),
    blitz_pile_left: z
      .number()
      .int()
      .min(0)
      .max(GAME_RULES.MAX_BLITZ_PILE)
      .optional()
      .describe("Cards left in their Blitz pile. 0 means they blitzed."),
    cards_played: z
      .number()
      .int()
      .min(0)
      .max(GAME_RULES.MAX_CARDS_PLAYED)
      .optional()
      .describe("Cards they put in the middle (Dutch piles)."),
    round_total: z
      .number()
      .int()
      .min(GAME_RULES.MIN_ROUND_SCORE)
      .max(GAME_RULES.MAX_ROUND_SCORE)
      .optional()
      .describe(
        "The round score if the table already did the math. Leave out blitz_pile_left and cards_played when set.",
      ),
  })
  .describe("One player's round.");

const roundInput = z.object({
  game_id: z.string().min(1),
  round_number: z
    .number()
    .int()
    .positive()
    .describe("The round being scored: next_round from get_game when recording."),
  scores: z
    .array(playerScore)
    .min(2)
    .max(GAME_RULES.MAX_PLAYERS)
    .describe("Exactly one entry per player in the game."),
});

const correctionInput = roundInput.extend({
  round_revision: z
    .number()
    .int()
    .nonnegative()
    .describe(
      "The round's revision from get_game's rounds list, as read before this correction.",
    ),
});

export function registerBlitzerTools(server: McpServer) {
  // Before any tool is registered, so Clerk's MCP analytics can time each one.
  // Also adds Clerk's submit_feedback tool when CLERK_SECRET_KEY is set.
  clerkInstrumentServer(server);
  // The client's own name from the initialize handshake, when this server
  // instance saw it; the User-Agent covers stateless requests.
  const clientInfoName = () => server.server.getClientVersion()?.name;
  const asPlayer = <I>(
    name: string,
    run: (caller: McpCaller, input: I) => Promise<unknown>,
  ) => asPlayerWith(name, run, clientInfoName);

  server.registerTool(
    "list_circles",
    {
      title: "List Circles and players",
      description:
        "Who you are, your Circles, and the members of each, to pick players for a new game.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    asPlayer("list_circles", (caller) => listCircles(caller)),
  );

  server.registerTool(
    "start_game",
    {
      title: "Start a game",
      description:
        "Start a Circle game. Name the Circle members playing (include yourself if you're playing) and any guests.",
      inputSchema: z.object({
        circle_id: z
          .string()
          .optional()
          .describe("Needed only when you are in more than one Circle."),
        players: z
          .array(z.string().min(1))
          .max(GAME_RULES.MAX_PLAYERS)
          .describe("Circle members playing, by name or player_id."),
        guests: z
          .array(z.string().trim().min(1).max(50))
          .max(GAME_RULES.MAX_PLAYERS)
          .optional()
          .describe("Names of players without a Blitzer account."),
        win_threshold: z
          .number()
          .int()
          .min(25)
          .max(200)
          .optional()
          .describe("Points to win. Defaults to 75."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    asPlayer("start_game", startGame),
  );

  server.registerTool(
    "get_game",
    {
      title: "Get standings",
      description:
        "Standings, round scores and the next round number. Without game_id, your latest game in progress.",
      inputSchema: z.object({ game_id: z.string().optional() }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    asPlayer("get_game", getGame),
  );

  server.registerTool(
    "list_games",
    {
      title: "List recent games",
      description: "Your most recent games, newest first, with final or current standings.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(10).optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    asPlayer("list_games", listGames),
  );

  server.registerTool(
    "record_round",
    {
      title: "Record a round",
      description:
        "Save one round's scores for the whole table. Sending the same round again with the same scores is safe.",
      inputSchema: roundInput,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    asPlayer("record_round", recordRound),
  );

  server.registerTool(
    "correct_round",
    {
      title: "Correct a round",
      description:
        "Replace the scores of a round already recorded, for every player. Pass the round_revision from get_game; if the round changed since, read it again. Can reopen or finish the game.",
      inputSchema: correctionInput,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    asPlayer("correct_round", correctRound),
  );

  server.registerTool(
    "get_game_situation",
    {
      title: "How the game stands",
      description:
        "Gap to the leader, each player's pace and rounds to win at that pace, blitz runs, lead changes, who could finish next round, and Circle record watch. Without game_id, your latest game in progress.",
      inputSchema: z.object({ game_id: z.string().optional() }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    asPlayer("get_game_situation", getGameSituation),
  );

  server.registerTool(
    "get_my_stats",
    {
      title: "My stats",
      description:
        "Your form (last 10 games and last 30 days against your usual), wins against an even share for the table size, places, playing style and personal bests, from your latest 300 finished games.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    asPlayer("get_my_stats", (caller) => getMyStats(caller)),
  );

  server.registerTool(
    "get_head_to_head",
    {
      title: "Head to head",
      description:
        "Your record against one person you've played: who finished ahead, outright wins, average margin, current run and last meeting.",
      inputSchema: z.object({
        opponent: z
          .string()
          .trim()
          .min(1)
          .max(50)
          .describe("Their name as said at the table; a first name or the start of it is enough."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    asPlayer("get_head_to_head", getHeadToHead),
  );

  server.registerTool(
    "get_circle_summary",
    {
      title: "Circle summary",
      description:
        "A Circle's all-time standings, record book, recent winners and who's hot.",
      inputSchema: z.object({
        circle_id: z
          .string()
          .optional()
          .describe("Needed only when you are in more than one Circle."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    asPlayer("get_circle_summary", getCircleSummary),
  );

  server.registerTool(
    "get_my_badges",
    {
      title: "My badges",
      description:
        "Badges you've earned, the ones still locked with how to earn them, and how close each milestone's next tier is.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    asPlayer("get_my_badges", (caller) => getMyBadges(caller)),
  );

  server.registerTool(
    "get_game_story",
    {
      title: "Game story",
      description:
        "A short story of a finished game, the same one the game page shows. Without game_id, your latest finished game. Only for accounts with game stories turned on.",
      inputSchema: z.object({ game_id: z.string().optional() }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    asPlayer("get_game_story", getGameStory),
  );

  server.registerTool(
    "get_year_in_blitz",
    {
      title: "Year in Blitz",
      description:
        "Your year (games, wins, best round, rival, moments, badges) or your Circle's year. Defaults to the current recap year: this year from December, otherwise last year.",
      inputSchema: z.object({
        year: z.number().int().min(2000).max(2100).optional(),
        scope: z.enum(["me", "circle"]).optional().describe("Defaults to me."),
        circle_id: z
          .string()
          .optional()
          .describe("For scope circle, needed only when you are in more than one Circle."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    asPlayer("get_year_in_blitz", (caller, input: { year?: number; scope?: "me" | "circle"; circle_id?: string }) =>
      getYearInBlitz(caller, input),
    ),
  );
}
