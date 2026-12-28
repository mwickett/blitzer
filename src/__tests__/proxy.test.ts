/**
 * @jest-environment node
 */
import { NextRequest } from "next/server";

jest.mock("@clerk/nextjs/server", () => ({
  clerkMiddleware: (handler: unknown) => handler,
}));

import proxy from "../proxy";

const run = (path: string) =>
  (proxy as unknown as (auth: unknown, request: NextRequest) => Response | undefined)(
    {},
    new NextRequest(`https://www.blitzer.fun${path}`),
  );

describe("proxy", () => {
  it.each([
    "/guide%5C",
    "/guide/score-calculator%5c",
    "/mcp%5C?ref=x",
    "/%5C",
    "/guide%5C/",
    "/%5Cguide",
    "/guide%5Cscore-calculator",
  ])(
    "shows the not-found page for %s",
    (path) => {
      const rewrite = run(path)?.headers.get("x-middleware-rewrite");
      expect(new URL(rewrite!).pathname).toBe("/no-such-page");
    },
  );

  it.each(["/", "/guide", "/mcp", "/guide?q=%5C"])("leaves %s alone", (path) => {
    expect(run(path)).toBeUndefined();
  });
});
