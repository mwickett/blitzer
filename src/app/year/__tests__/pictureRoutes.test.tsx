/** @jest-environment node */
import type { ReactElement } from "react";
import { GET as playerPicture } from "../[year]/picture/route";
import { GET as circlePicture } from "../[year]/circle/picture/route";
import { circleYear, emptyPlayerYear, playerYear } from "../_testFixtures";

const mockAuth = jest.fn();
const mockGetMyYear = jest.fn();
const mockGetMyCircleYear = jest.fn();
const drawn: { element: ReactElement; init: ResponseInit & { width: number } }[] = [];
jest.mock("@clerk/nextjs/server", () => ({ auth: () => mockAuth() }));
jest.mock("@/server/queries/yearInBlitz", () => ({
  getMyYear: (year: number) => mockGetMyYear(year),
  getMyCircleYear: (year: number) => mockGetMyCircleYear(year),
}));
jest.mock("next/og", () => ({
  ImageResponse: class extends Response {
    constructor(element: ReactElement, init: ResponseInit & { width: number }) {
      super("png", init);
      drawn.push({ element, init });
    }
  },
}));

const params = (year: string) => ({ params: Promise.resolve({ year }) });
const request = new Request("https://example.invalid/year/2026/picture");
const drawnName = () => {
  const type = drawn.at(-1)!.element.type as { name: string };
  return type.name;
};

beforeEach(() => {
  jest.clearAllMocks();
  drawn.length = 0;
  jest.useFakeTimers({ now: new Date("2026-12-21T18:00:00Z") });
  mockAuth.mockResolvedValue({ userId: "clerk-1", orgId: "org_1" });
  mockGetMyYear.mockResolvedValue(playerYear);
  mockGetMyCircleYear.mockResolvedValue({ ...circleYear, circleName: "The Wicketts" });
});

afterEach(() => jest.useRealTimers());

describe("Year in Blitz pictures", () => {
  it("draws the signed-in player's year, never to be cached for anyone else", async () => {
    const response = await playerPicture(request, params("2026"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mockGetMyYear).toHaveBeenCalledWith(2026);
    expect(drawnName()).toBe("PlayerYearPicture");
    expect(drawn[0].element.props).toMatchObject({ year: playerYear, final: false });
    expect(drawn[0].init).toMatchObject({ width: 1080, height: 1350 });
  });

  it("draws a plain picture for a year without games", async () => {
    mockGetMyYear.mockResolvedValue(emptyPlayerYear);
    await playerPicture(request, params("2026"));
    expect(drawnName()).toBe("EmptyYearPicture");
  });

  it("draws the active Circle's year with its name", async () => {
    jest.setSystemTime(new Date("2027-01-02T18:00:00Z"));
    const response = await circlePicture(request, params("2026"));
    expect(response.status).toBe(200);
    expect(drawnName()).toBe("CircleYearPicture");
    expect(drawn[0].element.props).toMatchObject({
      circleName: "The Wicketts",
      final: true,
      year: circleYear,
    });
  });

  it("refuses signed-out visitors, players without a Circle and odd years", async () => {
    mockAuth.mockResolvedValue({ userId: null, orgId: null });
    expect((await playerPicture(request, params("2026"))).status).toBe(401);
    expect((await circlePicture(request, params("2026"))).status).toBe(401);

    mockAuth.mockResolvedValue({ userId: "clerk-1", orgId: null });
    expect((await circlePicture(request, params("2026"))).status).toBe(404);

    mockAuth.mockResolvedValue({ userId: "clerk-1", orgId: "org_1" });
    expect((await playerPicture(request, params("2099"))).status).toBe(404);
    expect(mockGetMyYear).not.toHaveBeenCalled();
    expect(mockGetMyCircleYear).not.toHaveBeenCalled();
  });
});
