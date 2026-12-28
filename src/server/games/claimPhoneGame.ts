import type { PostHog } from "posthog-node";
import type { PrismaClient, User } from "@/generated/prisma/client";
import { getGameCompletion } from "@/lib/gameLogic";
import type { Rejected, Result } from "@/lib/lobbies";
import { assignColorsToPlayers } from "@/lib/scoring/colors";
import { phoneGameSchema } from "@/lib/validation/submissions";
import { captureServerEvent } from "@/server/telemetry";
import { isUniqueConstraintError } from "@/server/users/provision";

type Reason = "invalid_input" | "claimed_by_another";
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

/**
 * Copies a game scored without an account into the host's history, as the
 * started pickup game it would have been. The browser picks the game's id, so
 * a retry after a lost response finds the first copy instead of making a
 * second. The winner is worked out here, never taken from the browser.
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

  const existingClaim = async (): Promise<ClaimResult | null> => {
    const existing = await db.game.findUnique({
      where: { id: game.id },
      select: { hostUserId: true },
    });
    if (!existing) return null;
    return existing.hostUserId === host.id
      ? { ok: true, gameId: game.id }
      : takenByAnother;
  };
  const claimed = await existingClaim();
  if (claimed) return claimed;

  const now = new Date();
  const past = (date: Date) => (date > now ? now : date);

  // The host's seat becomes their account; everyone else stays a guest under
  // the id the phone gave them, so exact ties between guests keep their order.
  const seatOf = (playerId: string | undefined) => {
    const player = game.players.find(({ id }) => id === playerId)!;
    return player.isHost
      ? { userId: host.id, guestId: null }
      : { userId: null, guestId: player.id };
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
    createdAt: past(round.savedAt),
    scores: round.scores.map((score) => ({
      ...seatOf(score.guestId),
      blitzPileRemaining: score.blitzPileRemaining ?? null,
      totalCardsPlayed: score.totalCardsPlayed ?? null,
      typedScore: score.typedScore ?? null,
    })),
  }));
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
          .map(({ id, name }) => ({ id, name, createdById: host.id })),
      });
      await tx.game.create({
        data: {
          id: game.id,
          kind: "PICKUP",
          hostUserId: host.id,
          createdAt: past(game.startedAt),
          startedAt: past(game.startedAt),
          winThreshold: game.winThreshold,
          isFinished: winnerId !== null,
          winnerId,
          endedAt: winnerId
            ? past(game.endedAt ?? game.rounds.at(-1)?.savedAt ?? now)
            : null,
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
