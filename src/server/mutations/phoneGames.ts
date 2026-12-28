"use server";

import prisma from "@/server/db/db";
import { claimPhoneGame, type ClaimResult } from "../games/claimPhoneGame";
import { ensureCurrentPrismaUser, requireAuthContext } from "./common";

/** Saves a game this browser scored signed out to the signed-in account. */
export async function savePhoneGameToAccount(
  input: unknown,
): Promise<ClaimResult> {
  const { userId, posthog } = await requireAuthContext("user");
  // A brand-new account may arrive here before Clerk's webhook does.
  const host = await ensureCurrentPrismaUser();
  return claimPhoneGame(prisma, { host, clerkUserId: userId, posthog }, input);
}
