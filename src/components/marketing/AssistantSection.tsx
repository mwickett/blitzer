import { Section, SectionEyebrow } from "./Section";
import { MarketingCta } from "./MarketingCta";

/**
 * Blitzer's MCP server (docs/mcp.md) told in plain words: connect Claude or
 * ChatGPT and talk to your games. The guide thread owns the setup page.
 */
export const ASSISTANT_GUIDE_PATH = "/guide/play-with-claude-and-chatgpt";

/**
 * Round 5 of the demo game in fixtures.ts, read out to Claude. One person
 * still scores for the whole table; they just say it instead of typing it.
 * Each entry must reproduce its score through cards − 2 × Blitz pile, exactly
 * one player blitzes, and the totals carry on from DEMO_PLAYERS.
 * AssistantSection.test.tsx asserts all three.
 */
export const ASSISTANT_DEMO_ROUND = {
  roundNumber: 5,
  entries: {
    priya: { blitzRemaining: 0, cardsPlayed: 12, score: 12 },
    dana: { blitzRemaining: 4, cardsPlayed: 15, score: 7 },
    mike: { blitzRemaining: 1, cardsPlayed: 18, score: 16 },
    tom: { blitzRemaining: 5, cardsPlayed: 10, score: 0 },
  },
  totals: { mike: 70, dana: 65, priya: 54, tom: 30 },
} as const;

type Turn = { from: "you" | "claude"; text: string };

const TRANSCRIPT: Turn[] = [
  {
    from: "you",
    text: "Round five. Priya blitzed with 12 cards. Dana had 4 left and played 15, I had 1 left and 18, Tom 5 left and 10.",
  },
  {
    from: "claude",
    text: "Round 5: Priya 12, Dana 7, you 16, Tom 0. Save it?",
  },
  { from: "you", text: "Yes" },
  {
    from: "claude",
    text: "Saved. You take the lead with 70, five clear of Dana, and you could finish it next round.",
  },
];

export const ASSISTANT_PROMPTS = [
  "How have I been playing lately?",
  "Do I usually beat Dana?",
  "Who's on a run in our Circle?",
  "Which badge am I closest to?",
  "What was my Year in Blitz?",
];

export function AssistantSection() {
  return (
    <Section ground="espresso">
      <div className="grid items-center gap-10 md:grid-cols-2 md:gap-14">
        <div>
          <SectionEyebrow tone="dark">Hands full of cards?</SectionEyebrow>
          <h2 className="font-display text-4xl font-bold leading-[1.08] tracking-[-0.018em] text-brand">
            Just tell Claude the score
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#c9b0a7]">
            Connect Blitzer to Claude and whoever is scoring can say the round
            instead of typing it. Claude does the math, reads the scores back,
            and saves them once you say yes. Got one wrong? Ask it to fix the
            round.
          </p>
          <p className="mt-3 text-base leading-relaxed text-[#c9b0a7]">
            Between games, ask about the history Blitzer has been keeping:
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {ASSISTANT_PROMPTS.map((prompt) => (
              <li
                key={prompt}
                className="rounded-full border-[1.5px] border-[#7a4038] px-3 py-1 text-[13px] font-semibold text-brand"
              >
                &ldquo;{prompt}&rdquo;
              </li>
            ))}
          </ul>
          <p className="mt-5 text-sm leading-relaxed text-[#c9b0a7]">
            Works with Claude on any plan, including free, on your phone or
            computer. ChatGPT can connect too on paid plans.
          </p>
          <div className="mt-6">
            <MarketingCta
              section="assistant"
              href={ASSISTANT_GUIDE_PATH}
              variant="inverse"
            >
              Connect Claude or ChatGPT →
            </MarketingCta>
          </div>
        </div>

        <figure className="rounded-xl border-[1.5px] border-brand bg-brand p-4">
          <figcaption className="mb-3 flex justify-between px-1 text-xs font-medium text-textMuted">
            <span>Talking to Claude</span>
            <span>Round {ASSISTANT_DEMO_ROUND.roundNumber}</span>
          </figcaption>
          <ol className="flex flex-col gap-2.5">
            {TRANSCRIPT.map((turn, index) => (
              <li
                key={index}
                className={
                  turn.from === "you"
                    ? "ml-8 self-end rounded-xl rounded-br-sm bg-brandAccent px-3.5 py-2.5 text-sm leading-snug text-brand"
                    : "mr-8 self-start rounded-xl rounded-bl-sm border-[1.5px] border-borderWarm bg-surfaceRaised px-3.5 py-2.5 text-sm leading-snug text-textBody"
                }
              >
                <span className="sr-only">
                  {turn.from === "you" ? "You: " : "Claude: "}
                </span>
                {turn.text}
              </li>
            ))}
          </ol>
        </figure>
      </div>
    </Section>
  );
}
