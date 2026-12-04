import { render, screen } from "@testing-library/react";
import ScoreCalculatorPage, {
  metadata,
} from "@/app/guide/score-calculator/page";
import sitemap from "@/app/sitemap";

describe("/guide/score-calculator", () => {
  it("puts the calculator first, then the rules, then a game", () => {
    render(<ScoreCalculatorPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Score calculator" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Score a round" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Score = cards played − (2 × Blitz cards left)"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Once someone reaches 75/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "printable score sheet" }),
    ).toHaveAttribute("href", "/guide/score-sheet");
    // Signed out, the call to action is Clerk's sign-up button.
    expect(
      screen.getByRole("button", { name: "Start a game" }),
    ).toBeInTheDocument();
  });

  it("is a listed guide page that shares as itself", () => {
    expect(metadata.alternates?.canonical).toBe("/guide/score-calculator");
    expect(sitemap().map((entry) => entry.url)).toContain(
      "https://www.blitzer.fun/guide/score-calculator",
    );
  });
});
