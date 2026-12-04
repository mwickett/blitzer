import { clerkClient } from "@clerk/nextjs/server";

const MEMBERSHIP_PAGE_SIZE = 100;

/**
 * Fetch the Clerk user IDs of every member of an organization (circle).
 *
 * Clerk's getOrganizationMembershipList defaults to 10 results per page,
 * so callers that skip pagination silently miss members in larger circles.
 */
export async function getOrgMemberClerkIds(
  organizationId: string
): Promise<Set<string>> {
  const client = await clerkClient();
  const memberIds = new Set<string>();
  let offset = 0;

  while (true) {
    const page = await client.organizations.getOrganizationMembershipList({
      organizationId,
      limit: MEMBERSHIP_PAGE_SIZE,
      offset,
    });

    for (const membership of page.data) {
      const memberId = membership.publicUserData?.userId;
      if (memberId) memberIds.add(memberId);
    }

    if (page.data.length < MEMBERSHIP_PAGE_SIZE) break;
    offset += MEMBERSHIP_PAGE_SIZE;
  }

  return memberIds;
}

/**
 * The organization's (Circle's) name, or null when Clerk can't say. Pages
 * that show it have a generic fallback, so a lookup failure never fails them.
 */
export async function getOrgName(
  organizationId: string
): Promise<string | null> {
  try {
    const client = await clerkClient();
    const organization = await client.organizations.getOrganization({
      organizationId,
    });
    return organization.name.trim() || null;
  } catch {
    return null;
  }
}

/**
 * The Circles (Clerk organizations) a user belongs to, for callers without a
 * browser session's active Circle, such as the MCP server.
 */
export async function getUserCircles(
  clerkUserId: string
): Promise<{ id: string; name: string }[]> {
  const client = await clerkClient();
  const circles: { id: string; name: string }[] = [];
  let offset = 0;

  while (true) {
    const page = await client.users.getOrganizationMembershipList({
      userId: clerkUserId,
      limit: MEMBERSHIP_PAGE_SIZE,
      offset,
    });

    for (const membership of page.data) {
      circles.push({
        id: membership.organization.id,
        name: membership.organization.name.trim() || "Circle",
      });
    }

    if (page.data.length < MEMBERSHIP_PAGE_SIZE) break;
    offset += MEMBERSHIP_PAGE_SIZE;
  }

  return circles;
}
