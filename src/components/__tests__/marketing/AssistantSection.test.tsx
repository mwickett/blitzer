import { render, screen } from "@testing-library/react";
import {
  AssistantSection,
  ASSISTANT_DEMO_ROUND,
  ASSISTANT_GUIDE_PATH,
} from "@/components/marketing/AssistantSection";
import { DEMO_PLAYERS, DEMO_WIN_THRESHOLD } from "@/components/marketing/fixtures";
import { calculateRoundScore } from "@/lib/validation/gameRules";

jest.mock("posthog-js/react", () => ({ usePostHog: () => null }));
jest.mock("@clerk/nextjs", () => ({}));

describe("AssistantSection", () => {
  it("links to the Claude and ChatGPT guide", () => {
    render(<AssistantSection />);
    expect(
      screen.getByRole("link", { name: /connect claude or chatgpt/i })
    ).toHaveAttribute("href", ASSISTANT_GUIDE_PATH);
  });

  it("keeps one scorer for the table and doesn't promise more than ChatGPT can do", () => {
    const { container } = render(<AssistantSection />);
    const copy = container.textContent ?? "";
    expect(copy).toMatch(/whoever is scoring/i);
    expect(copy).not.toMatch(/(their|your) own phone/i);
    expect(copy).toMatch(/ChatGPT can connect too on paid plans/);
  });

  it("plays a real round 5 that carries on from the demo game", () => {
    const entries = Object.entries(ASSISTANT_DEMO_ROUND.entries);
    expect(entries.filter(([, e]) => e.blitzRemaining === 0)).toHaveLength(1);

    for (const player of DEMO_PLAYERS) {
      const entry =
        ASSISTANT_DEMO_ROUND.entries[player.id as keyof typeof ASSISTANT_DEMO_ROUND.entries];
      expect(calculateRoundScore({
          blitzPileRemaining: entry.blitzRemaining,
          totalCardsPlayed: entry.cardsPlayed,
        })).toBe(entry.score);
      expect(
        ASSISTANT_DEMO_ROUND.totals[player.id as keyof typeof ASSISTANT_DEMO_ROUND.totals]
      ).toBe(player.score + entry.score);
      // Nobody has won yet, so "could finish it next round" still makes sense.
      expect(player.score + entry.score).toBeLessThan(DEMO_WIN_THRESHOLD);
    }
  });
});
