import "server-only";

import prisma from "@/server/db/db";
import { getOrgMemberClerkIds } from "@/server/clerkOrgs";
import { GAME_RULES } from "@/lib/validation/gameRules";

/** How far back the setup screen looks for guests worth offering again. */
const RECENT_GUEST_SEATS = 200;
const MAX_RETURNING_GUESTS = 12;

export interface RosterMember {
  id: string;
  username: string;
  avatarUrl: string | null;
  accentColor: string | null;
  preferredDeck: string | null;
  isCurrentUser: boolean;
}

export interface RosterGuest {
  id: string;
  name: string;
}

export interface NewGameRoster {
  members: RosterMember[];
  /** Guests who have played in this Circle, most recent first, one per name. */
  guests: RosterGuest[];
  /** Who sat at the Circle's latest game, for a one-tap repeat. */
  lastTable: {
    memberIds: string[];
    guestIds: string[];
    winThreshold: number;
  } | null;
}

/**
 * Everything the new-game screen needs to seat a Circle table in one step:
 * the members, the guests who have played before, and the latest table.
 */
export async function getNewGameRoster(
  orgId: string,
  clerkUserId: string,
): Promise<NewGameRoster> {
  const memberClerkIds = Array.from(await getOrgMemberClerkIds(orgId));

  const [users, guestSeats, lastGame] = await Promise.all([
    prisma.user.findMany({
      where: { clerk_user_id: { in: memberClerkIds }, deactivatedAt: null },
      select: {
        id: true,
        username: true,
        clerk_user_id: true,
        avatarUrl: true,
        accentColor: true,
        preferredDeck: true,
      },
      orderBy: { username: "asc" },
    }),
    prisma.gamePlayers.findMany({
      where: {
        guestId: { not: null },
        game: { organizationId: orgId, kind: "CIRCLE" },
      },
      orderBy: { game: { createdAt: "desc" } },
      take: RECENT_GUEST_SEATS,
      select: { guestId: true, guestUser: { select: { name: true } } },
    }),
    prisma.game.findFirst({
      where: { organizationId: orgId, kind: "CIRCLE" },
      orderBy: { createdAt: "desc" },
      select: {
        winThreshold: true,
        players: { select: { userId: true, guestId: true } },
      },
    }),
  ]);

  // Setup used to make a new guest row for every game, so one person can
  // have many. Offer each name once, as the row they played with last.
  const guests: RosterGuest[] = [];
  const seenNames = new Set<string>();
  for (const seat of guestSeats) {
    if (!seat.guestId || !seat.guestUser) continue;
    const key = seat.guestUser.name.trim().toLowerCase();
    if (!key || seenNames.has(key)) continue;
    seenNames.add(key);
    guests.push({ id: seat.guestId, name: seat.guestUser.name.trim() });
    if (guests.length >= MAX_RETURNING_GUESTS) break;
  }

  const memberIds = new Set(users.map((user) => user.id));
  const guestIds = new Set(guests.map((guest) => guest.id));
  const lastMembers = (lastGame?.players ?? []).flatMap((player) =>
    player.userId && memberIds.has(player.userId) ? [player.userId] : [],
  );
  const lastGuests = (lastGame?.players ?? []).flatMap((player) =>
    player.guestId && guestIds.has(player.guestId) ? [player.guestId] : [],
  );
  const seated = lastMembers.length + lastGuests.length;

  return {
    members: users.map(({ clerk_user_id, ...user }) => ({
      ...user,
      isCurrentUser: clerk_user_id === clerkUserId,
    })),
    guests,
    lastTable:
      lastGame && seated >= 2 && seated <= GAME_RULES.MAX_PLAYERS
        ? {
            memberIds: lastMembers,
            guestIds: lastGuests,
            winThreshold: lastGame.winThreshold,
          }
        : null,
  };
}
