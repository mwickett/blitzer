import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Must be named `mock*` — jest.mock factories are hoisted above imports and
// may only reference out-of-scope variables whose names begin with "mock".
const mockCapture = jest.fn();
jest.mock("posthog-js/react", () => ({
  usePostHog: () => ({ capture: mockCapture }),
}));

// Records the redirects the start-game button hands to Clerk.
jest.mock("@clerk/nextjs", () => ({
  Show: ({ when, children }: { when: string; children: React.ReactNode }) =>
    when === "signed-out" ? children : null,
  SignUpButton: ({
    children,
    forceRedirectUrl,
    signInForceRedirectUrl,
  }: {
    children: React.ReactNode;
    forceRedirectUrl?: string;
    signInForceRedirectUrl?: string;
  }) => (
    <div
      data-testid="sign-up"
      data-redirect={forceRedirectUrl}
      data-sign-in-redirect={signInForceRedirectUrl}
    >
      {children}
    </div>
  ),
}));

import { MarketingCta, StartGameCta } from "@/components/marketing/MarketingCta";

describe("MarketingCta", () => {
  beforeEach(() => mockCapture.mockClear());

  it("renders a link to the destination", () => {
    render(
      <MarketingCta section="hero" href="/guide">
        See how it works
      </MarketingCta>
    );

    expect(
      screen.getByRole("link", { name: "See how it works" })
    ).toHaveAttribute("href", "/guide");
  });

  it("captures a snake_case event with the section and destination, and no PII", async () => {
    const user = userEvent.setup();
    render(
      <MarketingCta section="hero" href="/guide">
        See how it works
      </MarketingCta>
    );

    await user.click(screen.getByRole("link", { name: "See how it works" }));

    expect(mockCapture).toHaveBeenCalledWith("marketing_cta_clicked", {
      section: "hero",
      destination: "/guide",
    });
  });
});

describe("StartGameCta", () => {
  beforeEach(() => mockCapture.mockClear());

  it("signs a visitor up straight into a new game and counts the click", async () => {
    const user = userEvent.setup();
    render(<StartGameCta section="hero" />);

    expect(screen.getByTestId("sign-up")).toHaveAttribute("data-redirect", "/games/new");
    // A visitor who already has an account and signs in lands there too.
    expect(screen.getByTestId("sign-up")).toHaveAttribute(
      "data-sign-in-redirect",
      "/games/new",
    );
    await user.click(screen.getByRole("button", { name: "Start a game" }));
    expect(mockCapture).toHaveBeenCalledWith("marketing_cta_clicked", {
      section: "hero",
      destination: "sign-up",
    });
  });
});
