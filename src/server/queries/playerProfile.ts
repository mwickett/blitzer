import type { PrismaClient } from "@/generated/prisma/client";
import prisma from "@/server/db/db";
import { requireAuthContext } from "../mutations/common";
import { getBadgeGamesForUser } from "./badges";
import { computePlayerProfile, type PlayerProfile } from "@/lib/stats/playerProfile";
import {
  computeHeadToHead,
  listOpponents,
  matchOpponents,
  type HeadToHead,
  type Opponent,
} from "@/lib/stats/headToHead";

type Db = Pick<PrismaClient, "$queryRaw">;

/**
 * Player stats from one bounded load: the same latest finished games that
 * badges read (BADGE_GAMES_WINDOW), so every number covers the same games.
 */
export async function getPlayerProfileForUser(
  userId: string,
  db: Db = prisma,
  now = new Date(),
): Promise<PlayerProfile> {
  return computePlayerProfile(await getBadgeGamesForUser(userId, db), userId, now);
}

export type HeadToHeadLookup =
  | { status: "found"; headToHead: HeadToHead }
  | { status: "ambiguous"; candidates: Opponent[] }
  | { status: "not_found"; opponents: Opponent[] };

/**
 * Head-to-head with an opponent named the way a person would say it. The
 * name is matched only against people the user has finished games with.
 */
export async function getHeadToHeadForUser(
  userId: string,
  opponentName: string,
  db: Db = prisma,
): Promise<HeadToHeadLookup> {
  const games = await getBadgeGamesForUser(userId, db);
  const opponents = listOpponents(games, userId);
  const matches = matchOpponents(opponents, opponentName);
  if (matches.length === 1) {
    return { status: "found", headToHead: computeHeadToHead(games, userId, matches[0]) };
  }
  if (matches.length > 1) return { status: "ambiguous", candidates: matches };
  return { status: "not_found", opponents: opponents.slice(0, 10) };
}

/**
 * The signed-in player against one opponent, by the opponent's user or guest
 * id. Only people they have finished a game with can be found, so the id
 * reveals nothing about anyone else.
 */
export async function getMyHeadToHead(opponentId: string): Promise<HeadToHead | null> {
  const { prismaUserId } = await requireAuthContext("prismaId");
  const games = await getBadgeGamesForUser(prismaUserId);
  const opponent = listOpponents(games, prismaUserId).find((o) => o.id === opponentId);
  return opponent ? computeHeadToHead(games, prismaUserId, opponent) : null;
}
