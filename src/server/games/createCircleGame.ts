import type { PostHog } from "posthog-node";
import prisma from "@/server/db/db";
import { Prisma } from "@/generated/prisma/client";
import { captureServerEvent } from "@/server/telemetry";
import { getOrgMemberClerkIds } from "@/server/clerkOrgs";
import {
  resolvePlayerColor,
  assignColorsToPlayers,
} from "@/lib/scoring/colors";
import { circleGameSchema, deckSchema } from "@/lib/validation/submissions";

/** Who is creating the game, already authorized for `orgId`. */
export type CircleGameCreator = {
  clerkUserId: string;
  prismaUserId: string;
  /** The Circle the caller has verified membership of. */
  orgId: string;
  posthog: Pick<PostHog, "captureImmediate">;
  /** Where the request came from, recorded only when it is not the app. */
  source?: "mcp";
};

/**
 * Creates a Circle game with its roster: members by local user id, guests by
 * name. Shared by the setup screen's server action and the MCP server, so both
 * validate, colour and record games the same way.
 */
export async function createCircleGame(
  creator: CircleGameCreator,
  input: unknown,
) {
  const { orgId, prismaUserId } = creator;
  const parsed = circleGameSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      reason: "invalid_input" as const,
      message: parsed.error.issues[0].message,
    };
  }
  const { users, winThreshold } = parsed.data;

  const regularPlayerIds = users.filter((u) => !u.isGuest).map((u) => u.id);
  const returningGuestIds = users
    .filter((u) => u.isGuest && u.returningGuest)
    .map((u) => u.id);

  // A returning guest keeps their row, so it must be one who has already
  // played in this Circle: the same test the setup screen offers them by.
  if (returningGuestIds.length > 0) {
    const known = await prisma.guestUser.count({
      where: {
        id: { in: returningGuestIds },
        games: { some: { game: { organizationId: orgId, kind: "CIRCLE" } } },
      },
    });
    if (known !== returningGuestIds.length) {
      return {
        ok: false as const,
        reason: "invalid_input" as const,
        message: "One or more guests are no longer available.",
      };
    }
  }

  // One lookup serves both membership validation and accent-color defaults
  const regularPlayers =
    regularPlayerIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: regularPlayerIds }, deactivatedAt: null },
          select: { id: true, clerk_user_id: true, accentColor: true, preferredDeck: true },
        })
      : [];

  if (regularPlayers.length !== regularPlayerIds.length) {
    return {
      ok: false as const,
      reason: "invalid_input" as const,
      message: "One or more players are no longer available.",
    };
  }

  // Validate that non-guest players are members of the active circle
  if (regularPlayerIds.length > 0) {
    const memberClerkIds = await getOrgMemberClerkIds(orgId);

    for (const player of regularPlayers) {
      if (!memberClerkIds.has(player.clerk_user_id)) {
        return {
          ok: false as const,
          reason: "invalid_input" as const,
          message: "All players must be members of the active circle.",
        };
      }
    }
  }

  // Resolve colors: game override (none at creation) > user default > auto-assign
  const colorInputs = users.map((u) => {
    const userDefault = regularPlayers.find((p) => p.id === u.id);
    return {
      id: u.id,
      resolvedColor:
        u.accentColor ??
        resolvePlayerColor({
          gameColor: null,
          userDefault: userDefault?.accentColor ?? null,
        }),
    };
  });
  const playerColors = assignColorsToPlayers(colorInputs);
  // An explicit pick (including "no deck") wins over the saved preference.
  const playerDecks = new Map(
    users.map((u) => {
      const saved = regularPlayers.find((p) => p.id === u.id)?.preferredDeck;
      const fallback = deckSchema.safeParse(saved).success ? saved! : null;
      return [u.id, u.deck !== undefined ? u.deck : fallback];
    }),
  );

  try {
    // Game, guests, and players are created atomically so a failure part-way
    // through can't leave an orphaned game behind
    const newGame = await prisma.$transaction(async (tx) => {
      const game = await tx.game.create({
        data: {
          organizationId: orgId,
          winThreshold,
        },
      });

      // Guests need individual creates to map their temporary client-side
      // IDs to real rows (createMany does not return rows)
      const guestDbIds = new Map<string, string>();
      for (const player of users) {
        if (player.isGuest && player.returningGuest) {
          guestDbIds.set(player.id, player.id);
        } else if (player.isGuest && player.username) {
          const guestUser = await tx.guestUser.create({
            data: {
              name: player.username.trim(),
              createdById: prismaUserId,
              organizationId: orgId,
            },
          });
          guestDbIds.set(player.id, guestUser.id);
        }
      }

      const playerRows = users.flatMap(
        (player): Prisma.GamePlayersCreateManyInput[] => {
          const accentColor = playerColors[player.id] ?? null;
          const deck = playerDecks.get(player.id) ?? null;
          if (player.isGuest) {
            const guestId = guestDbIds.get(player.id);
            return guestId ? [{ gameId: game.id, guestId, accentColor, deck }] : [];
          }
          return [{ gameId: game.id, userId: player.id, accentColor, deck }];
        },
      );

      await tx.gamePlayers.createMany({ data: playerRows });

      return game;
    });

    captureServerEvent(creator.posthog, {
      distinctId: creator.clerkUserId,
      event: "create_game",
      properties: {
        gameId: newGame.id,
        game_id: newGame.id,
        playerCount: users.length,
        guestPlayerCount: users.filter((u) => u.isGuest).length,
        returning_guest_count: returningGuestIds.length,
        deck_count: [...playerDecks.values()].filter(Boolean).length,
        win_threshold: winThreshold ?? 75,
        source: creator.source ?? "app",
      },
    });

    return { ok: true as const, gameId: newGame.id };
  } catch (error) {
    console.error("Error creating game:", error);
    throw error;
  }
}
