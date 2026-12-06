import prisma from "../db/db";
import { getOrgMemberClerkIds } from "../clerkOrgs";
import { getNewGameRoster } from "../queries/newGameRoster";

jest.mock("server-only", () => ({}));
jest.mock("../clerkOrgs", () => ({ getOrgMemberClerkIds: jest.fn() }));
jest.mock("../db/db", () => ({
  __esModule: true,
  default: {
    user: { findMany: jest.fn() },
    gamePlayers: { findMany: jest.fn() },
    game: { findFirst: jest.fn() },
  },
}));

const user = (id: string, clerkId: string, extra: Record<string, unknown> = {}) => ({
  id,
  username: id,
  clerk_user_id: clerkId,
  avatarUrl: null,
  accentColor: null,
  preferredDeck: null,
  ...extra,
});
const guestSeat = (guestId: string, name: string) => ({ guestId, guestUser: { name } });
const player = (userId: string | null, guestId: string | null = null) => ({ userId, guestId });

const findUsers = prisma.user.findMany as jest.Mock;
const findGuestSeats = prisma.gamePlayers.findMany as jest.Mock;
const findLastGame = prisma.game.findFirst as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  (getOrgMemberClerkIds as jest.Mock).mockResolvedValue(new Set(["clerk-alice", "clerk-bob"]));
  findUsers.mockResolvedValue([
    user("alice", "clerk-alice", { accentColor: "#356f9f", preferredDeck: "pump" }),
    user("bob", "clerk-bob"),
  ]);
  findGuestSeats.mockResolvedValue([]);
  findLastGame.mockResolvedValue(null);
});

describe("getNewGameRoster", () => {
  it("lists the Circle's active members and marks the caller", async () => {
    const roster = await getNewGameRoster("org_1", "clerk-alice");

    expect(roster.members).toEqual([
      {
        id: "alice",
        username: "alice",
        avatarUrl: null,
        accentColor: "#356f9f",
        preferredDeck: "pump",
        isCurrentUser: true,
      },
      expect.objectContaining({ id: "bob", isCurrentUser: false }),
    ]);
    // Clerk ids stay on the server.
    expect(roster.members[0]).not.toHaveProperty("clerk_user_id");
    expect(roster.guests).toEqual([]);
    expect(roster.lastTable).toBeNull();

    // Only this Circle's members, and nobody who has been deactivated.
    expect(findUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { clerk_user_id: { in: ["clerk-alice", "clerk-bob"] }, deactivatedAt: null },
      }),
    );
  });

  it("reads guests and the last table from this Circle's games only, with a bound", async () => {
    await getNewGameRoster("org_1", "clerk-alice");

    const circleGame = { organizationId: "org_1", kind: "CIRCLE" };
    const guestQuery = findGuestSeats.mock.calls[0][0];
    expect(guestQuery.where).toEqual({ guestId: { not: null }, game: circleGame });
    expect(guestQuery.take).toBe(200);
    expect(guestQuery.orderBy).toEqual({ game: { createdAt: "desc" } });
    const lastQuery = findLastGame.mock.calls[0][0];
    expect(lastQuery.where).toEqual(circleGame);
    expect(lastQuery.orderBy).toEqual({ createdAt: "desc" });
  });

  it("offers each guest name once, as the row they played with last", async () => {
    findGuestSeats.mockResolvedValue([
      guestSeat("gran-3", "Gran"),
      guestSeat("opa-1", " Opa "),
      guestSeat("gran-2", "gran"),
      guestSeat("gran-1", "GRAN "),
      { guestId: "blank", guestUser: { name: "   " } },
      { guestId: "orphan", guestUser: null },
    ]);

    const roster = await getNewGameRoster("org_1", "clerk-alice");
    expect(roster.guests).toEqual([
      { id: "gran-3", name: "Gran" },
      { id: "opa-1", name: "Opa" },
    ]);
  });

  it("stops at 12 returning guests", async () => {
    findGuestSeats.mockResolvedValue(
      Array.from({ length: 20 }, (_, index) => guestSeat(`g${index}`, `Guest ${index}`)),
    );
    const roster = await getNewGameRoster("org_1", "clerk-alice");
    expect(roster.guests).toHaveLength(12);
    expect(roster.guests[11]).toEqual({ id: "g11", name: "Guest 11" });
  });

  it("returns the latest table with its target so a repeat is one tap", async () => {
    findGuestSeats.mockResolvedValue([guestSeat("gran", "Gran")]);
    findLastGame.mockResolvedValue({
      winThreshold: 100,
      players: [player("alice"), player("bob"), player(null, "gran")],
    });

    const roster = await getNewGameRoster("org_1", "clerk-alice");
    expect(roster.lastTable).toEqual({
      memberIds: ["alice", "bob"],
      guestIds: ["gran"],
      winThreshold: 100,
    });
  });

  it("leaves out people who can no longer be seated", async () => {
    // Carol left the Circle or was deactivated; an older guest row fell
    // outside the offered guests.
    findGuestSeats.mockResolvedValue([guestSeat("gran", "Gran")]);
    findLastGame.mockResolvedValue({
      winThreshold: 75,
      players: [player("alice"), player("carol"), player(null, "gran"), player(null, "stranger")],
    });

    const roster = await getNewGameRoster("org_1", "clerk-alice");
    expect(roster.lastTable).toEqual({ memberIds: ["alice"], guestIds: ["gran"], winThreshold: 75 });
  });

  it("offers no last table when fewer than two of its players remain", async () => {
    findLastGame.mockResolvedValue({
      winThreshold: 75,
      players: [player("alice"), player("carol"), player(null, "stranger")],
    });

    const roster = await getNewGameRoster("org_1", "clerk-alice");
    expect(roster.lastTable).toBeNull();
  });
});
