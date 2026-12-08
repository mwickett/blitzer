import { render, screen } from "@testing-library/react";
import HeadToHeadPage from "../page";
import { computeHeadToHead } from "@/lib/stats/headToHead";
import type { BadgeGame } from "@/lib/scoring/badges";

const mockGetMyHeadToHead = jest.fn();
const mockNotFound = jest.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
jest.mock("@/server/pageAuth", () => ({ requireSignedIn: jest.fn() }));
jest.mock("@/server/queries/playerProfile", () => ({
  getMyHeadToHead: (id: string) => mockGetMyHeadToHead(id),
}));
jest.mock("@/server/queries/badges", () => ({ BADGE_GAMES_WINDOW: 300 }));
jest.mock("next/navigation", () => ({ notFound: () => mockNotFound() }));

const game = (id: string, day: number, me: number, dad: number, winnerId: string): BadgeGame => ({
  gameId: id,
  finishedAt: new Date(Date.UTC(2026, 10, day)).toISOString(),
  winnerId,
  winThreshold: 75,
  players: [
    { id: "me", name: "mike" },
    { id: "dad", name: "Dad" },
  ],
  scoresByRound: { me: [me], dad: [dad] },
  deltasByRound: { me: [me], dad: [dad] },
  blitzByRound: { me: [null], dad: [null] },
});

const params = (playerId: string) => ({ params: Promise.resolve({ playerId }) });

describe("HeadToHeadPage", () => {
  it("shows who finished ahead, the margins and recent games together", async () => {
    mockGetMyHeadToHead.mockResolvedValue({
      ...computeHeadToHead(
        [game("g1", 1, 80, 40, "me"), game("g2", 2, 30, 77, "dad"), game("g3", 3, 76, 70, "me")],
        "me",
        { id: "dad", name: "Dad", gamesTogether: 3 },
      ),
      myName: "Mike",
    });
    render(await HeadToHeadPage(params("dad")));

    expect(mockGetMyHeadToHead).toHaveBeenCalledWith("dad");
    expect(screen.getByRole("heading", { name: "You vs Dad" })).toBeInTheDocument();
    expect(screen.getByText("You 2, Dad 1")).toBeInTheDocument();
    expect(screen.getByText("Dad by 0.3")).toBeInTheDocument();
    // The player's own card carries their initial, not the "Y" of "You".
    expect(screen.getByText("M")).toBeInTheDocument();
    expect(screen.queryByText("Y")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Nov 3, 2026/ })).toHaveAttribute("href", "/games/g3");
  });

  it("is not found for someone the player hasn't played", async () => {
    mockGetMyHeadToHead.mockResolvedValue(null);
    await expect(HeadToHeadPage(params("stranger"))).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
