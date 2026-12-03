import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import PlayerYearPage, { generateMetadata } from "../[year]/page";
import { emptyPlayerYear, playerYear } from "../_testFixtures";

const mockRequireSignedIn = jest.fn();
const mockGetMyYear = jest.fn();
jest.mock("@/server/pageAuth", () => ({ requireSignedIn: () => mockRequireSignedIn() }));
jest.mock("@/server/queries/yearInBlitz", () => ({
  getMyYear: (year: number) => mockGetMyYear(year),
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

const card = (title: string) => screen.getByText(title).closest("li")!;

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date("2026-12-21T18:00:00Z") });
  mockRequireSignedIn.mockResolvedValue({ userId: "user_1", orgId: "org_1" });
  mockGetMyYear.mockResolvedValue(playerYear);
});

afterEach(() => jest.useRealTimers());

describe("Your year in Blitz", () => {
  it("adds up the year so far, with its records, rival, moments and badges", async () => {
    await renderPage(PlayerYearPage(params("2026")));
    expect(mockGetMyYear).toHaveBeenCalledWith(2026);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your 2026 so far");
    expect(screen.getByText(/It's final on January 1/)).toBeInTheDocument();

    const numbers = screen.getAllByRole("definition").map((d) => d.textContent);
    expect(numbers).toEqual(
      expect.arrayContaining(["4", "10 rounds", "3", "75% of your games", "7", "256"]),
    );

    expect(card("Best round")).toHaveTextContent("+44Round 1, Dec 31");
    expect(within(card("Best round")).getByRole("link")).toHaveAttribute("href", "/games/g4");
    expect(card("Closest win")).toHaveTextContent(
      "On the tiebreakLevel on points, fewer Blitz cards left, Dec 24",
    );
    expect(card("Top rival")).toHaveTextContent(
      "4 games together. You finished ahead 3 times, Ben 1 time.",
    );
    expect(card("Longest win streak")).toHaveTextContent("2 in a row");
    expect(card("Busiest month")).toHaveTextContent("December3 games finished");

    expect(screen.getByText("Short fuses")).toBeInTheDocument();
    expect(screen.getByText("Won the very next game after a loss")).toBeInTheDocument();

    expect(screen.getByText("2 badges for the first time ever.")).toBeInTheDocument();
    const blitzer = screen.getByRole("link", { name: /Blitzer/ });
    expect(blitzer).toHaveAttribute("href", "/badges#badge-blitzer");
    expect(blitzer).toHaveTextContent("BlitzerNewReached bronze");
    expect(screen.getByRole("link", { name: /Short fuse/ })).toHaveTextContent(
      "Short fuseEarned 3 times",
    );

    expect(screen.getByTestId("share")).toHaveAttribute("data-path", "/year/2026/picture");
    expect(screen.getByTestId("share")).toHaveAttribute(
      "data-text",
      "My 2026 in Dutch Blitz so far, scored with Blitzer.",
    );
    expect(screen.getByRole("link", { name: "Your Circle's 2026" })).toHaveAttribute(
      "href",
      "/year/2026/circle",
    );
  });

  it("is final once the year has turned", async () => {
    jest.setSystemTime(new Date("2027-01-02T18:00:00Z"));
    await renderPage(PlayerYearPage(params("2026")));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Your 2026$/);
    expect(screen.getByTestId("share")).toHaveAttribute(
      "data-text",
      "My 2026 in Dutch Blitz, scored with Blitzer.",
    );
  });

  it("invites a first game when the year has none", async () => {
    mockGetMyYear.mockResolvedValue(emptyPlayerYear);
    mockRequireSignedIn.mockResolvedValue({ userId: "user_1", orgId: null });
    await renderPage(PlayerYearPage(params("2026")));
    expect(screen.getByText("No finished games yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start a game" })).toHaveAttribute("href", "/games/new");
    expect(screen.queryByTestId("share")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Circle/ })).not.toBeInTheDocument();
  });

  it("turns away years that haven't happened or aren't years", async () => {
    await expect(PlayerYearPage(params("2027"))).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(PlayerYearPage(params("26"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mockGetMyYear).not.toHaveBeenCalled();
    expect(await generateMetadata(params("2026"))).toEqual({
      title: "Your 2026 in Blitz — Blitzer",
    });
  });
});
