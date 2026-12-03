import Link from "next/link";
import { pageMetadata } from "@/lib/siteMetadata";
import { GAME_RULES } from "@/lib/validation/gameRules";
import { GuidePageHeader, Prose } from "@/components/marketing/Prose";
import { StartGameCta } from "@/components/marketing/MarketingCta";
import { ScoreCalculator } from "@/components/marketing/ScoreCalculator";

export const metadata = pageMetadata({
  title: "Dutch Blitz score calculator — Blitzer",
  description:
    "Score a round of Dutch Blitz in seconds: type each player's Blitz cards left and cards played, and the calculator does the minus-twos. Free, no account needed.",
  path: "/guide/score-calculator",
});

export default function ScoreCalculatorPage() {
  return (
    <>
      <GuidePageHeader
        title="Score calculator"
        intro="Type in each player's cards for the round. The calculator does the doubling."
      />

      <ScoreCalculator />

      <Prose className="mt-10">
        <h2>How a round is scored</h2>
        <p>
          Every card a player got onto the Dutch piles in the middle is worth a
          point. Every card still in their Blitz pile costs two. Whoever called
          Blitz has an empty Blitz pile, so they lose nothing.
        </p>
        <p>
          <strong>Score = cards played − (2 × Blitz cards left)</strong>
        </p>

        <h2>Who wins</h2>
        <p>
          Add each round to a running total. Once someone reaches{" "}
          {GAME_RULES.POINTS_TO_WIN} at the end of a round, the game is over and
          the highest total wins. Some tables play to a different number, and
          Blitzer lets you set your own.
        </p>
        <p>
          There&apos;s more on why the doubling stings in{" "}
          <Link href="/guide/how-scoring-works">how scoring works</Link>, and a{" "}
          <Link href="/guide/score-sheet">printable score sheet</Link> if your
          table would rather use paper.
        </p>
      </Prose>

      <section className="mt-10 rounded-xl border-[1.5px] border-borderWarm bg-surfaceRaised p-6">
        <h2 className="font-display text-xl font-bold tracking-[-0.018em] text-brandAccent">
          Playing a whole game?
        </h2>
        <p className="mt-2 text-base leading-relaxed text-textBody">
          Blitzer keeps the running total from round to round, shows who&apos;s
          ahead and calls the winner. One phone scores the whole table.
        </p>
        <div className="mt-4 grid sm:flex">
          <StartGameCta section="score_calculator" />
        </div>
      </section>
    </>
  );
}
