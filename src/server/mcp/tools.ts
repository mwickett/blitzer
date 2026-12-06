import { clerkClient } from "@clerk/nextjs/server";
import type { PostHog } from "posthog-node";
import type { User } from "@/generated/prisma/client";
import prisma from "@/server/db/db";
import { resolveClerkUser } from "@/server/users/provision";
import { getOrgMemberClerkIds, getUserCircles } from "@/server/clerkOrgs";
import { createCircleGame } from "@/server/games/createCircleGame";
import { writeRound } from "@/server/scoring/writeRound";
import { assertGameScoringAccess } from "@/server/scoring/access";
import { followUpRoundWrite } from "@/server/scoring/followUpRoundWrite";
import { getGameById, type GameDetail } from "@/server/queries/games";
import transformGameData from "@/lib/gameLogic";
import { SITE_URL } from "@/lib/siteMetadata";
import { Prisma } from "@/generated/prisma/client";
import { buildScoredGameSeries } from "@/lib/scoring/gameHighlights";
import { computeGameSituation } from "@/lib/stats/gameSituation";
import {
  computeCircleForm,
  describeCircleRecord,
  recordWatch,
} from "@/lib/stats/circleSummary";
import {
  BADGE_GAMES_WINDOW,
  getBadgesForUser,
  loadBadgeGames,
} from "@/server/queries/badges";
import {
  getCircleYearGames,
  getYearHistoryForUser,
} from "@/server/queries/yearInBlitz";
import {
  currentRecapYear,
  summarizeCircleYear,
  summarizePlayerYear,
} from "@/lib/scoring/yearInBlitz";
import {
  milestoneProgress,
  summarizeBadges,
  summarizeCircleYearAloud,
  summarizePlayerYearAloud,
} from "@/lib/stats/spokenRecaps";
import { tellGameStory } from "@/server/ai/gameStory";
import { isFeatureEnabledForUser } from "@/featureFlags";
import { getCircleRecordsForOrg } from "@/server/queries/circleRecords";
import { getCircleStandingsForOrg } from "@/server/queries/circleStandings";
import {
  getHeadToHeadForUser,
  getPlayerProfileForUser,
} from "@/server/queries/playerProfile";

/** A refusal whose message is safe and useful to read back to the player. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}

/** The signed-in player an MCP token speaks for. */
export type McpCaller = {
  clerkUserId: string;
  user: Pick<User, "id" | "username">;
  circles: { id: string; name: string }[];
  posthog: Pick<PostHog, "captureImmediate">;
};

/**
 * Resolves the local player for a verified Clerk user id. Provisions the row
 * the same way pickup joins do, in case the user.created webhook is late.
 */
export async function resolveMcpCaller(
  clerkUserId: string,
  posthog: McpCaller["posthog"],
): Promise<McpCaller> {
  const user = await resolveClerkUser(clerkUserId, async () => {
    const clerkUser = await (await clerkClient()).users.getUser(clerkUserId);
    return {
      email: clerkUser.primaryEmailAddress?.emailAddress ?? "",
      username: clerkUser.username,
      avatarUrl: clerkUser.imageUrl,
    };
  });
  if (user.deactivatedAt) throw new ToolError("This account has been deleted.");
  const circles = await getUserCircles(clerkUserId);
  return { clerkUserId, user, circles, posthog };
}

function appUrl() {
  return process.env.NEXT_PUBLIC_APP_URL || SITE_URL;
}

function normalize(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Matches a spoken name or an id to exactly one candidate. */
function matchOne<T extends { id: string; name: string }>(
  candidates: T[],
  reference: string,
  what: string,
): T {
  const byId = candidates.find((candidate) => candidate.id === reference);
  if (byId) return byId;
  const wanted = normalize(reference);
  const matches = candidates.filter(
    (candidate) => normalize(candidate.name) === wanted,
  );
  if (matches.length === 1) return matches[0];
  const names = candidates.map((candidate) => candidate.name).join(", ");
  if (matches.length > 1)
    throw new ToolError(
      `More than one ${what} is called "${reference}". Use their id instead.`,
    );
  throw new ToolError(`No ${what} called "${reference}". Choose from: ${names}.`);
}

function pickCircle(caller: McpCaller, circleId?: string) {
  if (caller.circles.length === 0)
    throw new ToolError(
      "You are not in a Circle yet. Set one up in Blitzer first (Circles > Set up a Circle).",
    );
  if (circleId) {
    const circle = caller.circles.find(
      (candidate) => candidate.id === circleId,
    );
    if (!circle) throw new ToolError("You are not a member of that Circle.");
    return circle;
  }
  if (caller.circles.length > 1)
    throw new ToolError(
      `You are in several Circles, so pass circle_id. Your Circles: ${caller.circles
        .map((circle) => `${circle.name} (${circle.id})`)
        .join(", ")}.`,
    );
  return caller.circles[0];
}

async function circleMembers(circleId: string) {
  const clerkIds = [...(await getOrgMemberClerkIds(circleId))];
  const users = await prisma.user.findMany({
    where: { clerk_user_id: { in: clerkIds }, deactivatedAt: null },
    select: { id: true, username: true },
    orderBy: { username: "asc" },
  });
  return users.map((user) => ({ id: user.id, name: user.username }));
}

export async function listCircles(caller: McpCaller) {
  const circles = await Promise.all(
    caller.circles.map(async (circle) => ({
      circle_id: circle.id,
      name: circle.name,
      members: (await circleMembers(circle.id)).map((member) => ({
        player_id: member.id,
        name: member.name,
      })),
    })),
  );
  return {
    you: { player_id: caller.user.id, name: caller.user.username },
    circles,
  };
}

/** The Circle whose permissions apply to this game, when the caller is in it. */
function callerOrgFor(caller: McpCaller, game: Pick<GameDetail, "organizationId">) {
  return caller.circles.some((circle) => circle.id === game.organizationId)
    ? (game.organizationId ?? undefined)
    : undefined;
}

/**
 * Loads a game the caller played in or that belongs to one of their Circles.
 * Any other game reads as missing, so ids can't be probed.
 */
async function loadGame(caller: McpCaller, gameId: string) {
  const game = await getGameById(gameId);
  const isPlayer = game?.players.some(
    (player) => player.user?.clerk_user_id === caller.clerkUserId,
  );
  if (!game || (!isPlayer && !callerOrgFor(caller, game)))
    throw new ToolError("No game with that id.");
  return game;
}

function assertCanScore(caller: McpCaller, game: GameDetail) {
  try {
    assertGameScoringAccess(game, {
      userId: caller.clerkUserId,
      orgId: callerOrgFor(caller, game),
    });
  } catch {
    throw new ToolError(
      game.kind === "CIRCLE"
        ? "Only members of this game's Circle can score it."
        : game.kind === "PICKUP" && !game.startedAt
          ? "This pickup game hasn't started yet. Start it in the app first."
          : "You can't score this game.",
    );
  }
}

function playerName(player: GameDetail["players"][number]) {
  return player.user?.username ?? player.guestUser?.name ?? "Unknown player";
}

/** Standings in the shape tools return, with a sentence to read aloud. */
export function describeGame(game: GameDetail) {
  const standings = transformGameData(game).sort(
    (a, b) => b.total - a.total,
  );
  const roundsPlayed = game.rounds.length;
  const winner = standings.find((player) => player.isWinner);
  const lastRound = game.rounds.at(-1);
  const order = standings
    .map((player) => `${player.username} ${player.total}`)
    .join(", ");
  const situation = computeGameSituation(
    buildScoredGameSeries(game),
    game.winThreshold,
    game.isFinished,
  );
  const summary = game.isFinished
    ? `${winner?.username ?? "Nobody"} won after ${roundsPlayed} rounds. Final scores: ${order}.`
    : roundsPlayed === 0
      ? `No rounds yet. First to ${game.winThreshold} wins.`
      : `After round ${roundsPlayed}: ${order}. First to ${game.winThreshold} wins.`;
  return {
    game_id: game.id,
    url: `${appUrl()}/games/${game.id}`,
    kind: game.kind.toLowerCase(),
    status: game.isFinished ? "finished" : "in_progress",
    win_threshold: game.winThreshold,
    rounds_played: roundsPlayed,
    next_round: game.isFinished ? null : (lastRound?.round ?? 0) + 1,
    winner: winner?.username ?? null,
    players: standings.map((player) => ({
      player_id: player.id,
      name: player.username,
      is_guest: player.isGuest,
      total: player.total,
      points_to_win: game.isFinished
        ? 0
        : Math.max(game.winThreshold - player.total, 0),
      round_scores: player.scoresByRound,
    })),
    // correct_round needs the revision the agent read, so a stale or retried
    // correction can't silently undo a newer edit.
    rounds: game.rounds.map((round) => ({
      round_number: round.round,
      revision: round.revision,
    })),
    summary,
    // Live commentary after the standings: who took the round, blitz runs,
    // lead changes and who could finish next round.
    commentary: situation.summary.slice(1),
  };
}

export async function startGame(
  caller: McpCaller,
  input: {
    circle_id?: string;
    players: string[];
    guests?: string[];
    win_threshold?: number;
  },
) {
  const circle = pickCircle(caller, input.circle_id);
  const members = await circleMembers(circle.id);
  const chosen = input.players.map((reference) =>
    matchOne(members, reference, "member of this Circle"),
  );
  const users = [
    ...chosen.map((member) => ({ id: member.id })),
    ...(input.guests ?? []).map((name, index) => ({
      id: `guest-${index}`,
      username: name,
      isGuest: true,
    })),
  ];
  const result = await createCircleGame(
    {
      clerkUserId: caller.clerkUserId,
      prismaUserId: caller.user.id,
      orgId: circle.id,
      posthog: caller.posthog,
      source: "mcp",
    },
    { users, winThreshold: input.win_threshold },
  );
  if (!result.ok) throw new ToolError(result.message);
  const game = await getGameById(result.gameId);
  if (!game) throw new ToolError("The game was created but could not be loaded.");
  return describeGame(game);
}

export async function getGame(caller: McpCaller, input: { game_id?: string }) {
  return describeGame(await loadGameAtTable(caller, input.game_id));
}

/** The named game, or without an id the caller's latest game in progress. */
async function loadGameAtTable(caller: McpCaller, gameId?: string) {
  if (gameId) return loadGame(caller, gameId);
  // Without an id, the caller's latest unfinished game is the one at the table.
  const latest = await prisma.game.findFirst({
    where: {
      isFinished: false,
      kind: { in: ["CIRCLE", "PICKUP"] },
      // An unstarted pickup lobby is not a game at the table yet.
      startedAt: { not: null },
      OR: [
        { players: { some: { user: { clerk_user_id: caller.clerkUserId } } } },
        {
          kind: "CIRCLE",
          organizationId: { in: caller.circles.map((circle) => circle.id) },
        },
      ],
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (!latest)
    throw new ToolError("You have no game in progress. Start one with start_game.");
  return loadGame(caller, latest.id);
}

export async function listGames(caller: McpCaller, input: { limit?: number }) {
  const games = await prisma.game.findMany({
    where: {
      OR: [
        { players: { some: { user: { clerk_user_id: caller.clerkUserId } } } },
        {
          kind: "CIRCLE",
          organizationId: { in: caller.circles.map((circle) => circle.id) },
        },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: input.limit ?? 5,
    select: { id: true },
  });
  const details = await Promise.all(
    games.map((game) => getGameById(game.id)),
  );
  return {
    games: details.flatMap((game) =>
      game
        ? [{ ...describeGame(game), started_at: game.startedAt?.toISOString() ?? null }]
        : [],
    ),
  };
}

export type SpokenScore = {
  player: string;
  blitz_pile_left?: number;
  cards_played?: number;
  round_total?: number;
};

/** Maps spoken player references to the game's roster, one score each. */
function toSubmittedScores(game: GameDetail, scores: SpokenScore[]) {
  const roster = game.players.map((player) => ({
    id: player.userId ?? player.guestId ?? player.id,
    name: playerName(player),
    player,
  }));
  const seen = new Set<string>();
  const submitted = scores.map((score) => {
    const { player } = matchOne(roster, score.player, "player in this game");
    const key = player.userId ?? player.guestId ?? player.id;
    if (seen.has(key))
      throw new ToolError(`${playerName(player)} has more than one score.`);
    seen.add(key);
    return {
      ...(player.userId ? { userId: player.userId } : { guestId: player.guestId! }),
      blitzPileRemaining: score.blitz_pile_left,
      totalCardsPlayed: score.cards_played,
      typedScore: score.round_total,
    };
  });
  const missing = roster.filter(
    ({ player }) => !seen.has(player.userId ?? player.guestId ?? player.id),
  );
  if (missing.length > 0)
    throw new ToolError(
      `Every player needs a score. Missing: ${missing.map((entry) => entry.name).join(", ")}.`,
    );
  return submitted;
}

// writeRound's messages speak to the scoring screen; point agents at tools.
function roundRefusal(
  reason: "invalid_input" | "round_conflict" | "stale_round" | "game_finished",
  message: string,
  kind: unknown,
) {
  switch (reason) {
    case "invalid_input":
      return message;
    case "round_conflict":
      return kind === "edit"
        ? "Someone changed that round just now. Read it back with get_game and try again."
        : "That round is already recorded with different scores. Read it back with get_game, or change it with correct_round.";
    case "stale_round":
      return "That isn't the next round. Call get_game for next_round.";
    case "game_finished":
      return "This game has finished. Use correct_round to fix a recorded round.";
  }
}

async function saveRound(
  caller: McpCaller,
  game: GameDetail,
  command: Record<string, unknown>,
) {
  const result = await writeRound(
    prisma,
    { userId: caller.clerkUserId, orgId: callerOrgFor(caller, game) },
    command,
  );
  if (!result.ok) throw new ToolError(roundRefusal(result.reason, result.message, command.kind));
  followUpRoundWrite(result, {
    clerkUserId: caller.clerkUserId,
    posthog: caller.posthog,
    source: "mcp",
  });
  const updated = await getGameById(game.id);
  if (!updated) throw new ToolError("The round was saved but the game could not be loaded.");
  return describeGame(updated);
}

export async function recordRound(
  caller: McpCaller,
  input: { game_id: string; round_number: number; scores: SpokenScore[] },
) {
  const game = await loadGame(caller, input.game_id);
  assertCanScore(caller, game);
  return saveRound(caller, game, {
    kind: "create",
    gameId: game.id,
    roundNumber: input.round_number,
    scores: toSubmittedScores(game, input.scores),
  });
}

export async function correctRound(
  caller: McpCaller,
  input: {
    game_id: string;
    round_number: number;
    round_revision: number;
    scores: SpokenScore[];
  },
) {
  const game = await loadGame(caller, input.game_id);
  assertCanScore(caller, game);
  const round = game.rounds.find((saved) => saved.round === input.round_number);
  if (!round) throw new ToolError(`Round ${input.round_number} hasn't been recorded.`);
  return saveRound(caller, game, {
    kind: "edit",
    gameId: game.id,
    roundId: round.id,
    expectedRevision: input.round_revision,
    scores: toSubmittedScores(game, input.scores),
  });
}

/** Pace, gaps, blitz runs and Circle record watch for a game, for commentary. */
export async function getGameSituation(
  caller: McpCaller,
  input: { game_id?: string },
) {
  const game = await loadGameAtTable(caller, input.game_id);
  const series = buildScoredGameSeries(game);
  const situation = computeGameSituation(series, game.winThreshold, game.isFinished);
  // Records span the whole Circle, so only current members get record watch;
  // a former member keeps their own game's standings but not the record book.
  const memberOrg = game.kind === "CIRCLE" ? callerOrgFor(caller, game) : undefined;
  const records = memberOrg ? await getCircleRecordsForOrg(memberOrg) : [];
  const names = new Map(series.players.map((p) => [p.id, p.name]));
  return {
    game_id: game.id,
    status: game.isFinished ? "finished" : "in_progress",
    rounds_played: situation.roundsPlayed,
    win_threshold: situation.winThreshold,
    leader: situation.leaderId ? names.get(situation.leaderId) : null,
    lead_margin: situation.leadMargin,
    lead_changes: situation.leadChanges,
    players: situation.players.map((p) => ({
      name: p.name,
      total: p.total,
      place: p.place,
      behind_leader: p.behindLeader,
      points_to_win: p.pointsToWin,
      last_round: p.lastRound,
      pace: p.pace,
      rounds_to_win_at_pace: p.roundsToWinAtPace,
      could_finish_next_round: p.withinBestRound,
      blitz_run: p.blitzRun,
    })),
    summary: [
      ...situation.summary,
      ...(game.isFinished ? [] : recordWatch(records, series.players, series.deltasByRound)),
    ],
  };
}

/** The caller's form, placings, style and bests from their latest games. */
export async function getMyStats(caller: McpCaller) {
  const p = await getPlayerProfileForUser(caller.user.id);
  const window = (w: typeof p.overall) => ({
    games: w.games,
    wins: w.wins,
    win_rate: Math.round(w.winRate * 100),
    even_share_win_rate: Math.round(w.fairShare * 100),
    wins_above_even_share: w.winsAboveFair,
    average_place: w.avgPlace,
    points_per_round: w.pointsPerRound,
    blitz_rate: Math.round(w.blitzRate * 100),
  });
  const s = p.style;
  return {
    sampled_games: p.sampledGames,
    form: p.form,
    overall: window(p.overall),
    last_10_games: window(p.recent),
    last_30_days: window(p.month),
    places: p.placement.counts,
    by_table_size: p.placement.byTableSize.map((t) => ({
      players: t.seats,
      games: t.games,
      wins: t.wins,
    })),
    style: {
      shape: s.shape,
      opening_rounds_average: s.openingAverage,
      later_rounds_average: s.finishAverage,
      round_score_spread: s.consistency,
      negative_round_rate: Math.round(s.negativeRoundRate * 100),
      best_round: s.bestRound?.value ?? null,
      worst_round: s.worstRound?.value ?? null,
      average_rounds_per_game: s.avgRoundsPerGame,
    },
    bests: {
      highest_total: p.bests.highestTotal?.value ?? null,
      biggest_win_margin: p.bests.biggestWin?.value ?? null,
      biggest_comeback: p.bests.biggestComeback?.value ?? null,
      fastest_win_rounds: p.bests.fastestWin?.value ?? null,
      longest_win_streak: p.bests.longestWinStreak,
      current_streak: p.bests.currentStreak,
    },
    summary: p.summary,
  };
}

/** The caller against one opponent they have played, named as spoken. */
export async function getHeadToHead(
  caller: McpCaller,
  input: { opponent: string },
) {
  const lookup = await getHeadToHeadForUser(caller.user.id, input.opponent);
  if (lookup.status === "ambiguous")
    throw new ToolError(
      `More than one player matches "${input.opponent}": ${lookup.candidates
        .map((c) => c.name)
        .join(", ")}. Which one?`,
    );
  if (lookup.status === "not_found")
    throw new ToolError(
      lookup.opponents.length
        ? `You haven't finished a game with anyone called "${input.opponent}". You've played: ${lookup.opponents
            .map((o) => o.name)
            .join(", ")}.`
        : "You haven't finished a game with anyone yet.",
    );
  const h = lookup.headToHead;
  const meeting = (m: typeof h.lastMeeting) =>
    m && { game_id: m.gameId, at: m.at, your_total: m.myTotal, their_total: m.theirTotal };
  return {
    opponent: h.opponent.name,
    games_together: h.gamesTogether,
    you_finished_ahead: h.aheadCount,
    they_finished_ahead: h.behindCount,
    tied: h.tiedCount,
    your_wins: h.myWins,
    their_wins: h.theirWins,
    average_margin: h.averageMargin,
    current_run: h.currentRun && {
      ahead: h.currentRun.leaderIsMe ? "you" : h.opponent.name,
      games: h.currentRun.length,
    },
    last_meeting: meeting(h.lastMeeting),
    your_biggest_win: meeting(h.myBiggestWin),
    their_biggest_win: meeting(h.theirBiggestWin),
    summary: h.summary,
  };
}

/** A Circle's standings, record book and recent form. */
export async function getCircleSummary(
  caller: McpCaller,
  input: { circle_id?: string },
) {
  const circle = pickCircle(caller, input.circle_id);
  const [standings, records, games] = await Promise.all([
    getCircleStandingsForOrg(circle.id),
    getCircleRecordsForOrg(circle.id),
    loadBadgeGames(
      Prisma.sql`g.kind = 'CIRCLE' AND g.organization_id = ${circle.id}`,
      BADGE_GAMES_WINDOW,
    ),
  ]);
  const form = computeCircleForm(games);
  const leaders = standings.standings.filter((row) => row.decidedGames > 0).slice(0, 3);
  return {
    circle: circle.name,
    standings: standings.standings.map((row) => ({
      name: row.displayName,
      games: row.gamesPlayed,
      wins: row.winCount,
      win_rate: Math.round(row.winRate),
    })),
    records: records.map((record) => ({
      kind: record.kind,
      value: record.value,
      player: record.playerName,
      game_id: record.gameId,
      at: record.at.toISOString(),
      sentence: describeCircleRecord(record),
    })),
    recent_winners: form.recentWinners,
    summary: [
      ...(leaders.length
        ? [
            `All-time win rates: ${leaders
              .map((row) => `${row.displayName} ${Math.round(row.winRate)} percent`)
              .join(", ")}.`,
          ]
        : []),
      ...form.summary,
    ],
  };
}

/** Badges earned and locked, with how far each milestone's next tier is. */
export async function getMyBadges(caller: McpCaller) {
  const progress = await getBadgesForUser(caller.user.id);
  return {
    earned: progress
      .filter((p) => p.count > 0)
      .map((p) => ({ name: p.badge.name, icon: p.badge.icon, times: p.count, first_game_id: p.firstGameId })),
    locked: progress
      .filter((p) => p.count === 0)
      .map((p) => ({ name: p.badge.name, how_to_earn: p.badge.rule })),
    milestones: milestoneProgress(progress).map((m) => ({
      name: m.name,
      tier: m.tier,
      next_tier: m.next?.tier ?? null,
      next_target: m.next?.target ?? null,
      remaining: m.next?.remaining ?? null,
    })),
    summary: summarizeBadges(progress),
  };
}

/**
 * The shared story of a finished game, the one the game page shows. Behind
 * the llm-features flag, evaluated for the caller as for email recipients.
 */
export async function getGameStory(caller: McpCaller, input: { game_id?: string }) {
  const profile = await prisma.user.findUnique({
    where: { id: caller.user.id },
    select: { email: true },
  });
  const enabled = await isFeatureEnabledForUser("llm-features", {
    clerkUserId: caller.clerkUserId,
    email: profile?.email,
    username: caller.user.username,
  });
  if (!enabled) throw new ToolError("Game stories aren't turned on for your account yet.");

  let gameId = input.game_id;
  if (!gameId) {
    const latest = await prisma.game.findFirst({
      where: {
        isFinished: true,
        kind: { in: ["CIRCLE", "PICKUP"] },
        OR: [
          { players: { some: { user: { clerk_user_id: caller.clerkUserId } } } },
          { kind: "CIRCLE", organizationId: { in: caller.circles.map((circle) => circle.id) } },
        ],
      },
      orderBy: [{ endedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      select: { id: true },
    });
    if (!latest) throw new ToolError("You haven't finished a game yet.");
    gameId = latest.id;
  }
  const game = await loadGame(caller, gameId);
  if (!game.isFinished) throw new ToolError("That game isn't finished yet, so it has no story.");
  const result = await tellGameStory(game, caller.clerkUserId, "game_story");
  if (!result) throw new ToolError("The story couldn't be written just now. Try again in a moment.");
  return { game_id: game.id, url: `${appUrl()}/games/${game.id}`, story: result.story };
}

/** A player's or a Circle's Year in Blitz, as on the /year pages. */
export async function getYearInBlitz(
  caller: McpCaller,
  input: { year?: number; scope?: "me" | "circle"; circle_id?: string },
  now = new Date(),
) {
  const year = input.year ?? currentRecapYear(now);
  if (year > now.getUTCFullYear()) throw new ToolError(`${year} hasn't happened yet.`);
  if (input.scope === "circle") {
    const circle = pickCircle(caller, input.circle_id);
    const summary = summarizeCircleYear(await getCircleYearGames(circle.id, year), year);
    return {
      circle: circle.name,
      url: `${appUrl()}/year/${year}/circle`,
      ...summary,
      summary: summarizeCircleYearAloud(summary, circle.name),
    };
  }
  const summary = summarizePlayerYear(
    await getYearHistoryForUser(caller.user.id, year),
    caller.user.id,
    year,
  );
  return {
    url: `${appUrl()}/year/${year}`,
    ...summary,
    badges: summary.badges.map((b) => ({ name: b.badge.name, tier: b.tier, times: b.times })),
    summary: summarizePlayerYearAloud(summary),
  };
}
