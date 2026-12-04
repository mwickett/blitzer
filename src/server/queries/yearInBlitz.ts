import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import prisma from "@/server/db/db";
import { getOrgName } from "@/server/clerkOrgs";
import {
  GAME_FINISHED_AT,
  loadBadgeGames,
  playedBy,
} from "@/server/queries/badges";
import {
  summarizeCircleYear,
  summarizePlayerYear,
  yearBounds,
  type CircleYear,
  type PlayerYear,
} from "@/lib/scoring/yearInBlitz";
import type { BadgeGame } from "@/lib/scoring/badges";
import { requireAuthContext } from "../mutations/common";

type Db = Pick<PrismaClient, "$queryRaw">;

/**
 * Enough finished games for a year of family game nights several times
 * over. A player's history also feeds badges, so it reaches back before the
 * year to tell a first badge from a repeat.
 */
export const YEAR_GAMES_LIMIT = 1000;

/** The user's finished games up to the end of `year`, newest first. */
export async function getYearHistoryForUser(
  userId: string,
  year: number,
  db: Db = prisma,
): Promise<BadgeGame[]> {
  const { end } = yearBounds(year);
  return loadBadgeGames(
    Prisma.sql`${playedBy(userId)} AND ${GAME_FINISHED_AT} < ${end}`,
    YEAR_GAMES_LIMIT,
    db,
  );
}

/** A Circle's finished Circle games in `year`. */
export async function getCircleYearGames(
  organizationId: string,
  year: number,
  db: Db = prisma,
): Promise<BadgeGame[]> {
  const { start, end } = yearBounds(year);
  return loadBadgeGames(
    Prisma.sql`g.kind = 'CIRCLE'
      AND g.organization_id = ${organizationId}
      AND ${GAME_FINISHED_AT} >= ${start}
      AND ${GAME_FINISHED_AT} < ${end}`,
    YEAR_GAMES_LIMIT,
    db,
  );
}

/** The signed-in player's year. */
export async function getMyYear(year: number): Promise<PlayerYear> {
  const { prismaUserId } = await requireAuthContext("prismaId");
  return summarizePlayerYear(
    await getYearHistoryForUser(prismaUserId, year),
    prismaUserId,
    year,
  );
}

export type NamedCircleYear = CircleYear & { circleName: string | null };

/** The active Circle's year, with its name when Clerk has it. */
export async function getMyCircleYear(year: number): Promise<NamedCircleYear> {
  const { orgId } = await requireAuthContext("org");
  const [games, circleName] = await Promise.all([
    getCircleYearGames(orgId, year),
    getOrgName(orgId),
  ]);
  return { ...summarizeCircleYear(games, year), circleName };
}
