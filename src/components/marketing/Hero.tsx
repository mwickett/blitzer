import Image from "next/image";
import { StartGameCta, MarketingCta } from "./MarketingCta";
import { ScoreEntryPreview } from "./ScoreEntryPreview";
import { FactsRow } from "./FactsRow";

const FAN = [
  { letter: "B", color: "#356f9f", left: "12%", top: "1.5cqw", rotate: "-16deg" },
  { letter: "L", color: "#c44536", left: "29%", top: "0cqw", rotate: "-5deg" },
  { letter: "I", color: "#8f6a0a", left: "47%", top: "0.2cqw", rotate: "6deg" },
  { letter: "T", color: "#2f7a45", left: "64%", top: "2cqw", rotate: "17deg" },
];

export function Hero() {
  return (
    <section className="border-b-[1.5px] border-borderWarm bg-brand px-6 py-14 md:py-20">
      <div className="mx-auto grid max-w-5xl items-center gap-12 md:grid-cols-[1.15fr_1fr] md:gap-14">
        <div className="text-center md:text-left">
          <Image
            src="/img/blitzer-logo.png"
            width={300}
            height={300}
            alt="Blitzer logo — line drawing of a windmill with hearts"
            priority
            className="mx-auto mb-6 h-auto w-[84px] md:mx-0 md:w-[100px]"
          />

          <h1 className="font-display text-5xl font-bold leading-[1.02] tracking-[-0.018em] text-brandAccent md:text-6xl">
            Keep score.
            <br />
            Settle scores.
          </h1>

          <p className="mt-5 font-display text-2xl font-semibold tracking-[-0.018em] text-brandAccent">
            Nobody has to do the math.
          </p>
          <p className="mx-auto mt-3 max-w-xl text-[17px] leading-relaxed text-textBody md:mx-0">
            Punch in everyone&apos;s Blitz pile and cards played. Blitzer does
            the minus-twos, keeps the totals, and tells you who&apos;s actually
            going to win.
          </p>

          {/* A stacked grid on phones so both buttons are the same width. */}
          <div className="mt-7 grid gap-3 sm:flex sm:flex-wrap sm:justify-center md:justify-start">
            <StartGameCta section="hero" />
            <MarketingCta section="hero" href="/guide" variant="ghost">
              See how it works →
            </MarketingCta>
          </div>

          <FactsRow className="mt-7 justify-center md:justify-start" />
        </div>

        {/* A fanned hand of deck cards behind the score entry it leads to.
            Sizes are relative to the container so the fan never overflows a
            narrow phone. */}
        <div className="@container relative mx-auto w-full max-w-[380px] pt-[27%] max-[359px]:-ml-3 max-[359px]:w-[calc(100%+1.5rem)]">
          {FAN.map((card) => (
            <span
              key={card.letter}
              aria-hidden="true"
              className="absolute flex aspect-[23/32] w-[24%] items-start justify-center rounded-[3cqw] pt-[3cqw] font-display text-[14cqw] font-bold leading-none text-brand shadow-[0_1px_0_rgb(41_8_6/0.25)]"
              style={{
                backgroundColor: card.color,
                left: card.left,
                top: card.top,
                rotate: card.rotate,
              }}
            >
              {card.letter}
            </span>
          ))}
          <div className="relative rounded-[22px] border-[1.5px] border-borderWarm bg-surfaceRaised p-3.5 shadow-[0_18px_40px_-22px_rgb(41_8_6/0.45)]">
            <ScoreEntryPreview />
          </div>
        </div>
      </div>
    </section>
  );
}
