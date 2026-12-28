import { render, screen } from "@testing-library/react";

const mockAuth = jest.fn();
jest.mock("@clerk/nextjs/server", () => ({
  auth: () => mockAuth(),
}));

const mockRedirect = jest.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT ${url}`);
});
jest.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
  usePathname: () => "/",
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn() }),
}));

const mockServerCapture = jest.fn();
jest.mock("@/app/posthog", () => ({
  __esModule: true,
  default: () => ({ capture: mockServerCapture }),
}));

import StartPage, { metadata as startMetadata } from "@/app/start/page";
import ScoreSheetPage, {
  metadata as sheetMetadata,
} from "@/app/guide/score-sheet/page";
import sitemap from "@/app/sitemap";

beforeEach(() => {
  jest.clearAllMocks();
});

describe("/start", () => {
  it("sends a signed-in scan straight to a new game, and counts it", async () => {
    mockAuth.mockResolvedValue({ userId: "user_123" });

    await expect(StartPage()).rejects.toThrow("NEXT_REDIRECT /games/new");
    expect(mockServerCapture).toHaveBeenCalledWith({
      distinctId: "user_123",
      event: "start_link_opened",
    });
  });

  it("tells a signed-out visitor how one phone scores the table", async () => {
    mockAuth.mockResolvedValue({ userId: null });

    render(await StartPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Score this game on one phone" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Up to eight players. You don't need an account to start."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start a game" })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "How scoring works" }),
    ).toHaveAttribute("href", "/guide/how-scoring-works");
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockServerCapture).not.toHaveBeenCalled();
  });

  it("stays out of search results", () => {
    expect(startMetadata.robots).toMatchObject({ index: false });
    const urls = sitemap().map((entry) => entry.url);
    expect(urls.some((url) => url.endsWith("/start"))).toBe(false);
  });
});

describe("/guide/score-sheet", () => {
  it("previews both printables, each with its own print button", async () => {
    render(await ScoreSheetPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Printable score sheet" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("article", { name: "Dutch Blitz score sheet" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("article", { name: "Cards for the box" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Print the score sheet" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Print cards for the box" }),
    ).toBeInTheDocument();
    // The print rules in globals.css select the printables by these names.
    expect(
      Array.from(document.querySelectorAll("[data-printable]")).map(
        (node) => node.getAttribute("data-printable"),
      ),
    ).toEqual(["score_sheet", "box_cards"]);
  });

  it("is a listed guide page that shares as itself", () => {
    expect(sheetMetadata.alternates?.canonical).toBe("/guide/score-sheet");
    expect(sitemap().map((entry) => entry.url)).toContain(
      "https://www.blitzer.fun/guide/score-sheet",
    );
  });
});
