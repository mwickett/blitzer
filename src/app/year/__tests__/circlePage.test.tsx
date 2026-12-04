import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import CircleYearPage from "../[year]/circle/page";
import { circleYear } from "../_testFixtures";

const mockRequireCircle = jest.fn();
const mockGetMyCircleYear = jest.fn();
jest.mock("@/server/pageAuth", () => ({ requireCircle: () => mockRequireCircle() }));
jest.mock("@/server/queries/yearInBlitz", () => ({
  getMyCircleYear: (year: number) => mockGetMyCircleYear(year),
}));
jest.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
jest.mock("../ShareYear", () => ({
  __esModule: true,
  default: (props: { picturePath: string; shareText: string; scope: string }) => (
    <div
      data-testid="share"
      data-path={props.picturePath}
      data-text={props.shareText}
      data-scope={props.scope}
    />
  ),
}));

const params = (year: string) => ({ params: Promise.resolve({ year }) });

async function renderPage(element: Promise<ReactNode>) {
  return render(<>{await element}</>);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date("2027-01-05T18:00:00Z") });
  mockRequireCircle.mockResolvedValue({ userId: "user_1", orgId: "org_1" });
  mockGetMyCircleYear.mockResolvedValue({ ...circleYear, circleName: "The Wicketts" });
});

afterEach(() => jest.useRealTimers());

describe("A Circle's year in Blitz", () => {
  it("names the Circle and ranks its players, sharing places on ties", async () => {
    await renderPage(CircleYearPage(params("2026")));
    expect(mockGetMyCircleYear).toHaveBeenCalledWith(2026);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^The Wicketts' 2026$/);

    const rows = within(screen.getByRole("table"))
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.textContent);
    expect(rows).toEqual(["1Ana134", "1Ben134", "3Nana120", "4Kit010"]);
    // A keyboard can reach the table to scroll it when it overflows.
    expect(screen.getByRole("group", { name: "Standings table" })).toHaveAttribute("tabindex", "0");
  });

  it("keeps the year's records, moments and a picture to share", async () => {
    await renderPage(CircleYearPage(params("2026")));
    const record = (title: string) => screen.getByText(title).closest("li")!;
    expect(record("Best round")).toHaveTextContent("+50Ana, round 1, Aug 1");
    expect(within(record("Best round")).getByRole("link")).toHaveAttribute("href", "/games/c3");
    expect(record("Closest finish")).toHaveTextContent("26 pointsBen won, Dec 24");
    expect(record("Longest game")).toHaveTextContent("3 roundsDec 24");
    expect(record("Busiest day")).toHaveTextContent("Dec 242 games finished");
    expect(screen.getByText("Finished a game below zero")).toBeInTheDocument();

    expect(screen.getByTestId("share")).toHaveAttribute("data-path", "/year/2026/circle/picture");
    expect(screen.getByTestId("share")).toHaveAttribute("data-scope", "circle");
    expect(screen.getByTestId("share")).toHaveAttribute(
      "data-text",
      "The Wicketts' 2026 in Dutch Blitz, scored with Blitzer.",
    );
    expect(screen.getByRole("link", { name: "Your own 2026" })).toHaveAttribute("href", "/year/2026");
  });

  it("falls back to a plain name when Clerk can't say what the Circle is called", async () => {
    jest.setSystemTime(new Date("2026-12-21T18:00:00Z"));
    mockGetMyCircleYear.mockResolvedValue({ ...circleYear, circleName: null });
    await renderPage(CircleYearPage(params("2026")));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your Circle's 2026 so far");
    expect(screen.getByTestId("share")).toHaveAttribute(
      "data-text",
      "Our 2026 in Dutch Blitz so far, scored with Blitzer.",
    );
  });

  it("invites a Circle game when the year has none", async () => {
    jest.setSystemTime(new Date("2026-12-21T18:00:00Z"));
    mockGetMyCircleYear.mockResolvedValue({
      ...circleYear,
      games: 0,
      rounds: 0,
      blitzes: 0,
      players: [],
      bestRound: null,
      closestFinish: null,
      longestGame: null,
      busiestDay: null,
      moments: [],
      circleName: "The Wicketts",
    });
    await renderPage(CircleYearPage(params("2026")));
    expect(screen.getByText("No finished Circle games yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New Circle game" })).toHaveAttribute(
      "href",
      "/games/new?type=circle",
    );
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("turns away a year that isn't one", async () => {
    await expect(CircleYearPage(params("1999"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mockGetMyCircleYear).not.toHaveBeenCalled();
  });
});
