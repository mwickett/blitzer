import type { PostHog } from "posthog-node";
import { after } from "next/server";
import prisma from "@/server/db/db";
import { captureServerEvent } from "@/server/telemetry";
import { sendGameCompleteEmail, EMAIL_INTER_SEND_DELAY_MS } from "../email";
import { isFeatureEnabledForUser } from "@/featureFlags";
import { storySourceKey, tellGameStory, tellPersonalGameStory } from "../ai/gameStory";
import { getGameById } from "../queries/games";
import type { RoundTransition, RoundWrite } from "./writeRound";

const PERSONAL_STORY_TIMEOUT_MS = 15_000;

/** Where a round write came from: the scoring screen or an agent over MCP. */
export type RoundWriteSource = "app" | "mcp";

/**
 * What follows a committed round write, wherever it came from (the scoring
 * screen or the MCP server): round and completion analytics, and on a finish
 * the completion emails and stories, all after the response.
 */
export function followUpRoundWrite(
  { write, transition }: { write: RoundWrite; transition: RoundTransition | null },
  {
    clerkUserId: userId,
    posthog,
    source,
  }: {
    clerkUserId: string;
    posthog: Pick<PostHog, "captureImmediate">;
    source: RoundWriteSource;
  },
) {
  // Retries that change nothing aren't new rounds or corrections.
  if (write.kind !== "unchanged") {
    captureServerEvent(posthog, {
      distinctId: userId,
      event: write.kind === "created" ? "round_recorded" : "round_corrected",
      properties: {
        game_id: write.gameId,
        game_kind: write.gameKind.toLowerCase(),
        round_number: write.roundNumber,
        player_count: write.playerCount,
        entry_mode: write.entryMode,
        source,
      },
    });
  }
  if (transition) {
    const finished = transition.kind === "finished";
    captureServerEvent(posthog, {
      distinctId: userId,
      event: finished ? "update_game_as_finished" : "game_reopened_after_edit",
      properties: {
        game_id: transition.gameId,
        game_kind: transition.gameKind.toLowerCase(),
        source,
        round_count: transition.roundCount,
        ...(finished
          ? {
              player_count: transition.players.length,
              guest_count: transition.players.filter((player) => player.guestId)
                .length,
              duration_minutes: Math.round(
                (Date.now() - transition.startedAt.getTime()) / 60_000,
              ),
            }
          : {}),
      },
    });
  }
  if (transition?.kind === "finished") {
    // Corrections to a finished game never reschedule. The result is re-read
    // just before sending, so a typo fixed by then is never announced. A game
    // that reopened and finished again leaves the email to its latest finish,
    // which has its own provider key. This does not promise once-only delivery.
    after(async () => {
      const recipients = transition.players.flatMap((player) =>
        player.user && !player.user.deactivatedAt ? [player.user] : [],
      );
      const guestNames = transition.players.flatMap((player) =>
        player.guestUser ? [player.guestUser.name] : [],
      );
      // The story is written once here, after the response, and only when a
      // recipient has llm-features; it is also cached for the game page.
      const wantsStory = await Promise.all(
        recipients.map((recipient) =>
          isFeatureEnabledForUser("llm-features", {
            clerkUserId: recipient.clerk_user_id,
            email: recipient.email,
            username: recipient.username,
          }),
        ),
      );
      let story: string | undefined;
      let game: Awaited<ReturnType<typeof getGameById>> = null;
      if (wantsStory.some(Boolean)) {
        const loaded = await getGameById(transition.gameId).catch(() => null);
        // A correction may land before this runs; a reopened game has no story.
        if (loaded?.isFinished) {
          game = loaded;
          story = (await tellGameStory(game, userId, "game_email"))?.story;
        }
      }
      // Players with their own style get a personal version, written in
      // parallel and time-boxed so slow generations can't hold up delivery.
      // Any failure falls back to the shared story.
      const storyGame = game;
      const timeout = AbortSignal.timeout(PERSONAL_STORY_TIMEOUT_MS);
      const personalStories = await Promise.all(
        recipients.map((recipient, index) =>
          storyGame && wantsStory[index] && recipient.storyPrompt
            ? tellPersonalGameStory(
                storyGame,
                { participantId: recipient.id, stylePrompt: recipient.storyPrompt },
                recipient.clerk_user_id,
                timeout,
              )
            : null,
        ),
      );
      // Re-read just before sending: a player who deleted their account since
      // the score was saved (flag checks and the story take a while) gets no mail,
      // and a game reopened by a correction has no result to announce.
      const result = await prisma.game.findUnique({
        where: { id: transition.gameId },
        select: {
          isFinished: true,
          winnerId: true,
          endedAt: true,
          rounds: { select: { id: true, revision: true } },
        },
      });
      if (!result?.isFinished || !result.winnerId || !result.endedAt) return;
      const { winnerId, endedAt } = result;
      if (endedAt.getTime() !== transition.endedAt?.getTime()) return;
      const winner = transition.players.find(
        (player) => (player.userId ?? player.guestId) === winnerId,
      );
      const winnerName =
        winner?.user?.username ?? winner?.guestUser?.name ?? "Winner";
      // A correction can change what the story tells without changing who won.
      const storyFits =
        storyGame !== null &&
        storySourceKey({ rounds: storyGame.rounds }) ===
          storySourceKey({ rounds: result.rounds });
      const stillActive = new Set(
        (
          await prisma.user.findMany({
            where: {
              id: { in: recipients.map((recipient) => recipient.id) },
              deactivatedAt: null,
            },
            select: { id: true },
          })
        ).map((recipient) => recipient.id),
      );
      let failed = 0;
      for (const [index, recipient] of recipients.entries()) {
        if (!stillActive.has(recipient.id)) continue;
        try {
          const personal = personalStories[index];
          const sent = await sendGameCompleteEmail({
            email: recipient.email,
            username: recipient.username,
            winnerUsername: winnerName,
            isWinner: recipient.id === winnerId,
            gameId: transition.gameId,
            winnerId,
            endedAt,
            userId: recipient.clerk_user_id,
            story:
              storyFits && wantsStory[index] ? (personal ?? story) : undefined,
            guestNames,
          });
          if (!sent.success) failed++;
        } catch {
          failed++;
        }
        if (index < recipients.length - 1)
          await new Promise((resolve) =>
            setTimeout(resolve, EMAIL_INTER_SEND_DELAY_MS),
          );
      }
      captureServerEvent(posthog, {
        distinctId: userId,
        event: "email_batch_completed",
        properties: {
          game_id: transition.gameId,
          recipient_count: stillActive.size,
          failed_count: failed,
        },
      });
    });
  }
}
