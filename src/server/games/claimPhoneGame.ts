import { randomUUID } from "node:crypto";
import type { PostHog } from "posthog-node";
import type { PrismaClient, User } from "@/generated/prisma/client";
import { getGameCompletion } from "@/lib/gameLogic";
import type { Rejected, Result } from "@/lib/lobbies";
import { assignColorsToPlayers } from "@/lib/scoring/colors";
import { phoneGameSchema } from "@/lib/validation/submissions";
import { captureServerEvent } from "@/server/telemetry";
import { isUniqueConstraintError } from "@/server/users/provision";

type Reason = "invalid_input" | "claimed_by_another" | "saved_differently";
export type ClaimResult = Result<{ gameId: string }, Reason>;

/** Who is claiming, already authenticated. */
export interface PhoneGameClaimant {
  host: Pick<User, "id" | "username" | "accentColor" | "preferredDeck">;
  clerkUserId: string;
  posthog: Pick<PostHog, "captureImmediate">;
}

const takenByAnother: Rejected<Reason> = {
  ok: false,
  reason: "claimed_by_another",
  message: "This game is already saved to another account.",
};

const savedDifferently: Rejected<Reason> = {
  ok: false,
  reason: "saved_differently",
  message:
    "This game is already in your account, but the scores on this phone are different. Nothing was changed.",
};

/** No phone kept a game before this; an older time is a clock that was wrong. */
const EARLIEST = Date.UTC(2020, 0, 1);

/** A round's scores as text. Guests have other ids once they are saved. */
function describeRound(
  scores: {
    isHost: boolean;
    blitzPileRemaining?: number | null;
    totalCardsPlayed?: number | null;
    typedScore?: number | null;
  }[],
) {
  return scores
    .map((score) =>
      [
        score.isHost ? "host" : "guest",
        score.blitzPileRemaining ?? "",
        score.totalCardsPlayed ?? "",
        score.typedScore ?? "",
      ].join(":"),
    )
    .sort()
    .join("|");
}

/**
 * Copies a game scored without an account into the host's history, as the
 * started pickup game it would have been. The browser picks the game's id, so
 * a retry after a lost response finds the first copy instead of making a
 * second. It counts as that copy only if it holds every round sent; the phone
 * deletes its own on success. The winner is worked out here, never taken from
 * the browser.
 *
 * Nothing is emailed: the only player with an address is looking at the game.
 */
export async function claimPhoneGame(
  db: PrismaClient,
  { host, clerkUserId, posthog }: PhoneGameClaimant,
  input: unknown,
): Promise<ClaimResult> {
  const parsed = phoneGameSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid_input",
      message: "This game couldn't be read, so it wasn't saved.",
    };
  }
  const game = parsed.data;
  const phoneHost = game.players.find((player) => player.isHost)!;

  const existingClaim = async (): Promise<ClaimResult | null> => {
    const existing = await db.game.findUnique({
      where: { id: game.id },
      select: {
        hostUserId: true,
        rounds: {
          orderBy: { round: "asc" },
          select: {
            scores: {
              select: {
                userId: true,
                blitzPileRemaining: true,
                totalCardsPlayed: true,
                typedScore: true,
              },
            },
          },
        },
      },
    });
    if (!existing) return null;
    if (existing.hostUserId !== host.id) return takenByAnother;
    const saved = existing.rounds.map(({ scores }) =>
      describeRound(
        scores.map((score) => ({ ...score, isHost: score.userId === host.id })),
      ),
    );
    const hasEveryRound = game.rounds.every(
      ({ scores }, index) =>
        saved[index] ===
        describeRound(
          scores.map((score) => ({
            ...score,
            isHost: score.guestId === phoneHost.id,
          })),
        ),
    );
    return hasEveryRound ? { ok: true, gameId: game.id } : savedDifferently;
  };
  const claimed = await existingClaim();
  if (claimed) return claimed;

  // Called in the order things happened, so no time comes before the last one.
  const now = Date.now();
  let latest = EARLIEST;
  const inOrder = (date: Date) => {
    latest = Math.min(now, Math.max(latest, date.getTime()));
    return new Date(latest);
  };
  const startedAt = inOrder(game.startedAt);

  // The host's seat becomes their account; everyone else becomes a new guest.
  // Ids are made here, since one from the browser could be another player's.
  // Handing them out in the phone's id order keeps exact ties between guests.
  const newIds = game.players.slice(1).map(() => randomUUID()).sort();
  const guestIds = new Map(
    game.players
      .filter((player) => !player.isHost)
      .map(({ id }) => id)
      .sort((a, b) => a.localeCompare(b))
      .map((id, index) => [id, newIds[index]]),
  );
  const seatOf = (playerId: string | undefined) => {
    const player = game.players.find(({ id }) => id === playerId)!;
    return player.isHost
      ? { userId: host.id, guestId: null }
      : { userId: null, guestId: guestIds.get(player.id)! };
  };
  const colors = assignColorsToPlayers(
    game.players.map((player) => ({
      id: player.id,
      resolvedColor: player.isHost ? host.accentColor : null,
    })),
  );
  const players = game.players.map((player) => ({
    ...seatOf(player.id),
    accentColor: colors[player.id],
    deck: player.isHost ? host.preferredDeck : null,
  }));
  const rounds = game.rounds.map((round, index) => ({
    round: index + 1,
    createdAt: inOrder(round.savedAt),
    scores: round.scores.map((score) => ({
      ...seatOf(score.guestId),
      blitzPileRemaining: score.blitzPileRemaining ?? null,
      totalCardsPlayed: score.totalCardsPlayed ?? null,
      typedScore: score.typedScore ?? null,
    })),
  }));
  const lastRoundAt = new Date(latest);
  const { winnerId } = getGameCompletion({
    isFinished: false,
    winThreshold: game.winThreshold,
    players: players.map((player, index) => ({
      ...player,
      id: game.players[index].id,
      user: player.userId ? { username: host.username } : null,
      guestUser: player.guestId ? { name: game.players[index].name } : null,
    })),
    rounds,
  });

  try {
    await db.$transaction(async (tx) => {
      await tx.guestUser.createMany({
        data: game.players
          .filter((player) => !player.isHost)
          .map(({ id, name }) => ({
            id: guestIds.get(id)!,
            name,
            createdById: host.id,
          })),
      });
      await tx.game.create({
        data: {
          id: game.id,
          kind: "PICKUP",
          hostUserId: host.id,
          createdAt: startedAt,
          startedAt,
          winThreshold: game.winThreshold,
          isFinished: winnerId !== null,
          winnerId,
          endedAt: winnerId ? inOrder(game.endedAt ?? lastRoundAt) : null,
          players: { create: players },
          rounds: {
            create: rounds.map(({ scores, ...round }) => ({
              ...round,
              scores: { create: scores },
            })),
          },
        },
      });
    });
  } catch (error) {
    // Two taps, or two tabs, saving at once: the other one won.
    if (!isUniqueConstraintError(error)) throw error;
    const winner = await existingClaim();
    if (!winner) throw error;
    return winner;
  }

  captureServerEvent(posthog, {
    distinctId: clerkUserId,
    event: "signed_out_game_claimed",
    properties: {
      game_id: game.id,
      player_count: game.players.length,
      round_count: game.rounds.length,
      is_finished: winnerId !== null,
    },
  });
  return { ok: true, gameId: game.id };
}
