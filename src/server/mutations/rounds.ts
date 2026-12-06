"use server";

import { refresh } from "next/cache";
import prisma from "@/server/db/db";
import { assertAccountActive, requireAuthContext } from "./common";
import { writeRound } from "../scoring/writeRound";
import { followUpRoundWrite } from "../scoring/followUpRoundWrite";
import type { SubmittedScore } from "@/lib/validation/submissions";

async function submit(input: unknown) {
  const { userId, user, posthog } = await requireAuthContext("user");
  await assertAccountActive(userId);
  const result = await writeRound(
    prisma,
    { userId, orgId: user.orgId ?? undefined },
    input,
  );
  if (!result.ok) return result;

  // Send the updated game page back with this response, so the scorer's
  // screen catches up without a second request.
  refresh();
  followUpRoundWrite(result, { clerkUserId: userId, posthog, source: "app" });
  return { ok: true as const, round: result.round };
}

export async function createRoundForGame(
  gameId: string,
  roundNumber: number,
  scores: SubmittedScore[],
) {
  return submit({ kind: "create", gameId, roundNumber, scores });
}

export async function updateRoundScores(
  gameId: string,
  roundId: string,
  scores: SubmittedScore[],
  expectedRevision: number,
) {
  return submit({ kind: "edit", gameId, roundId, scores, expectedRevision });
}
