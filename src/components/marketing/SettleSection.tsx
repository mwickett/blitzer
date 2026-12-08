import { Section } from "./Section";
import { WinProbabilityDemo } from "./WinProbabilityDemo";

export function SettleSection() {
  return (
    <Section ground="espresso">
      <div className="grid items-center gap-10 md:grid-cols-2 md:gap-14">
        <div>
          <h2 className="font-display text-4xl font-bold leading-[1.08] tracking-[-0.018em] text-brand">
            See who&apos;s likely to win
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#c9b0a7]">
            Blitzer plays out thousands of possible finishes from how your table
            has scored tonight and shows each player&apos;s chance of winning,
            so &ldquo;she&apos;s got this&rdquo; comes with a number.
          </p>
        </div>

        <WinProbabilityDemo />
      </div>
    </Section>
  );
}
