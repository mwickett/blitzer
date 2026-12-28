import "server-only";

import prisma from "@/server/db/db";

/** The viewer's score entry preference; "cards" when unknown. */
export async function getScoreEntryMode(
  clerkUserId: string,
): Promise<"cards" | "total"> {
  const user = await prisma.user.findUnique({
    where: { clerk_user_id: clerkUserId },
    select: { scoreEntryMode: true },
  });
  return user?.scoreEntryMode === "TOTAL" ? "total" : "cards";
}

export interface PickupHost {
  username: string;
  accentColor: string | null;
}

/**
 * How the host appears at their own table. Null for a new account whose
 * local row has not arrived yet; creating the game provisions it.
 */
export async function getPickupHost(
  clerkUserId: string,
): Promise<PickupHost | null> {
  return prisma.user.findUnique({
    where: { clerk_user_id: clerkUserId, deactivatedAt: null },
    select: { username: true, accentColor: true },
  });
}
