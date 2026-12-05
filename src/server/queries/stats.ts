import "server-only";

import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import prisma from "@/server/db/db";
import { requireAuthContext } from "../mutations/common";
import { ROUND_SCORE_SQL } from "@/lib/validation/gameRules";
import {
  getGameStatsForUser,
  getRecentGamesForUser,
  getRivalsForUser,
  getRoundStatsForUser,
  getWinStreaksForUser,
  getDeckStatsForUser,
  getWidestGamesForUser,
  getMomentHistoryGamesForUser,
  type DeckStat,
  type WidestGames,
  type RecentGame,
  type Rival,
  type WinStreaks,
} from "./playerStats";
import { getPlayerHighlightsForUser } from "./playerHighlights";
import { highlightMoments } from "@/components/insights/PlayerHighlights";
import { summarizeMomentHistory, type MomentHistory } from "@/lib/scoring/namedMoments";
import { getBadgeGamesForUser } from "./badges";
import { computeBadges, type BadgeProgress } from "@/lib/scoring/badges";
import { computePlayerProfile, type PlayerProfile } from "@/lib/stats/playerProfile";
import {
  normalizeDashboardLayout,
  type DashboardLayout,
} from "@/lib/dashboardLayout";

// Canonical single-round score expression — see ROUND_SCORE_SQL
const scoreExpr = Prisma.raw(ROUND_SCORE_SQL);

// The ...ForUser variants take an explicit internal user id and an optional
// Prisma client, so callers that already resolved the user don't repeat the lookup. The
// dashboard entry resolves the authenticated user and delegates.

type Db = PrismaClient | typeof prisma;

export type BattingAverageStats = {
  totalHandsPlayed: number;
  totalHandsWon: number;
  battingAverage: string;
};

export type ScoreExtreme = {
  score: number;
  /** Null, like blitzPileRemaining, when the round total was typed. */
  totalCardsPlayed: number | null;
  blitzPileRemaining: number | null;
};

export type ScoreExtremes = {
  highest: ScoreExtreme | null;
  lowest: ScoreExtreme | null;
};

export type GameRoundCount = {
  id: string;
  roundCount: number;
};

export type GameRoundExtremes = {
  longest: GameRoundCount | null;
  shortest: GameRoundCount | null;
};

export type DashboardStats = {
  battingAverage: BattingAverageStats;
  scoreExtremes: ScoreExtremes;
  cumulativeScore: number;
  gameRoundExtremes: GameRoundExtremes;
  games: Awaited<ReturnType<typeof getGameStatsForUser>>;
  rounds: Awaited<ReturnType<typeof getRoundStatsForUser>>;
  recentGames: RecentGame[];
  streaks: WinStreaks;
  rivals: Rival[];
  /** Plain-data highlight moments, so they cross to the client unchanged. */
  moments: DashboardMoment[];
  decks: DeckStat[];
  widest: WidestGames;
  /** Lead changes and named moments across recent finished games. */
  momentHistory: MomentHistory;
  /** Every badge, earned or locked, in catalog order. */
  badges: BadgeProgress[];
  /** Form, style and bests from the same games badges read (lib/stats). */
  profile: PlayerProfile;
};

export type DashboardMoment = ReturnType<typeof highlightMoments>[number];

// Streaks and the most-played rival already have their own cards.
const MOMENTS_COVERED_ELSEWHERE = new Set(["streak", "rival"]);

// Highest / lowest single-round score, each fetched with ORDER BY + LIMIT 1
// so the database does the aggregation instead of JS reducing every row
export async function getHighestAndLowestScoreForUser(
  userId: string,
  db: Db = prisma
): Promise<ScoreExtremes> {
  const [highestRows, lowestRows] = await Promise.all([
    db.$queryRaw<ScoreExtreme[]>(
      Prisma.sql`
        SELECT
          ${scoreExpr} as score,
          "totalCardsPlayed",
          "blitzPileRemaining"
        FROM "Score"
        WHERE "userId" = ${userId}
        ORDER BY ${scoreExpr} DESC, "created_at" DESC, id DESC
        LIMIT 1
      `
    ),
    db.$queryRaw<ScoreExtreme[]>(
      Prisma.sql`
        SELECT
          ${scoreExpr} as score,
          "totalCardsPlayed",
          "blitzPileRemaining"
        FROM "Score"
        WHERE "userId" = ${userId}
        ORDER BY ${scoreExpr} ASC, "created_at" DESC, id DESC
        LIMIT 1
      `
    ),
  ]);

  const highest = highestRows[0] ?? null;
  const lowest = lowestRows[0] ?? null;

  if (!highest) {
    return { highest: null, lowest: null };
  }

  // A lone score (or an all-equal history) has no distinct lowest
  if (!lowest || lowest.score === highest.score) {
    return { highest, lowest: null };
  }

  return { highest, lowest };
}

// Longest / shortest finished game by round count, aggregated with GROUP BY
// instead of loading every game and its rounds into memory
export async function getLongestAndShortestGamesByRoundsForUser(
  userId: string,
  db: Db = prisma
): Promise<GameRoundExtremes> {
  const roundCountExtreme = (order: "asc" | "desc") =>
    db.round.groupBy({
      by: ["gameId"],
      where: {
        game: {
          isFinished: true,
          players: { some: { userId } },
        },
      },
      _count: { _all: true },
      orderBy: { _count: { gameId: order } },
      take: 1,
    });

  const [longestRows, shortestRows] = await Promise.all([
    roundCountExtreme("desc"),
    roundCountExtreme("asc"),
  ]);

  const toGame = (row?: { gameId: string; _count: { _all: number } }) =>
    row ? { id: row.gameId, roundCount: row._count._all } : null;

  return {
    longest: toGame(longestRows[0]),
    shortest: toGame(shortestRows[0]),
  };
}

export async function getDashboardStatsForUser(
  userId: string,
  db: Db = prisma
): Promise<DashboardStats> {
  const [roundStats, scoreExtremes, gameRoundExtremes, games, recentGames, streaks, rivals, highlights, decks, widest, momentGames, badgeGames] =
    await Promise.all([
      getRoundStatsForUser(userId, db),
      getHighestAndLowestScoreForUser(userId, db),
      getLongestAndShortestGamesByRoundsForUser(userId, db),
      getGameStatsForUser(userId, db),
      getRecentGamesForUser(userId, db),
      getWinStreaksForUser(userId, db),
      getRivalsForUser(userId, db),
      getPlayerHighlightsForUser(userId, db),
      getDeckStatsForUser(userId, db),
      getWidestGamesForUser(userId, db),
      getMomentHistoryGamesForUser(userId, db),
      // One load feeds both badges and the stats profile.
      getBadgeGamesForUser(userId, db),
    ]);

  return {
    battingAverage: {
      // Typed round totals cannot say who blitzed, so they are left out.
      totalHandsPlayed: roundStats.breakdownRounds,
      totalHandsWon: roundStats.totalBlitzes,
      battingAverage: (roundStats.blitzPercentage / 100).toFixed(3),
    },
    scoreExtremes,
    cumulativeScore: roundStats.cumulativeScore,
    gameRoundExtremes,
    games,
    rounds: roundStats,
    recentGames,
    streaks,
    rivals,
    moments: highlightMoments(highlights).filter(
      (moment) => !MOMENTS_COVERED_ELSEWHERE.has(moment.key),
    ),
    decks,
    widest,
    momentHistory: summarizeMomentHistory(momentGames, userId),
    badges: computeBadges(badgeGames, userId),
    profile: computePlayerProfile(badgeGames, userId, new Date()),
  };
}

export async function getDashboardLayoutForUser(
  userId: string,
  db: Db = prisma,
): Promise<DashboardLayout> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { dashboardLayout: true },
  });
  return normalizeDashboardLayout(user?.dashboardLayout);
}

export async function getDashboard() {
  const { prismaUserId } = await requireAuthContext("prismaId");
  const [stats, layout] = await Promise.all([
    getDashboardStatsForUser(prismaUserId),
    getDashboardLayoutForUser(prismaUserId),
  ]);
  return { stats, layout };
}
