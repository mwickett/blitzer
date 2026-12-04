import { QrCode } from "./QrCode";
import { START_LABEL } from "./qr";

export const BOX_CARDS_PER_PAGE = 6;

function BoxCard({ qr }: { qr: string }) {
  return (
    <div className="flex h-[3.5in] w-[2.25in] flex-col items-center border-b border-r border-dashed border-[#290806]/45 px-[0.16in] py-[0.18in] text-center text-[#290806]">
      <p className="font-display text-[17pt] font-bold leading-none">Blitzer</p>
      <p className="mt-[0.05in] text-[8.5pt]">Keep score on one phone</p>
      <QrCode svg={qr} className="mt-[0.12in] h-[1.3in] w-[1.3in]" />
      <p className="mt-[0.1in] text-[9pt] font-semibold leading-tight">
        Scan to start a game
      </p>
      <p className="text-[8pt]">{START_LABEL}</p>
      <p className="mt-auto text-pretty border-t border-[#290806]/30 pt-[0.07in] text-[7pt] leading-snug">
        Each round: +1 for every card you played to the middle, −2 for every
        card left in your Blitz pile. Play to 75; the highest total wins.
      </p>
    </div>
  );
}

/**
 * Six cards to a page, each the size of a bridge card, to keep in the box
 * with the decks or tuck into one given as a gift.
 */
export function BoxCards({ qr }: { qr: string }) {
  return (
    <article
      aria-label="Cards for the box"
      className="w-[6.75in] bg-white text-[#290806]"
    >
      <div className="grid grid-cols-3 border-l border-t border-dashed border-[#290806]/45">
        {Array.from({ length: BOX_CARDS_PER_PAGE }, (_, index) => (
          // One card is enough for a screen reader; the rest are copies.
          <div key={index} aria-hidden={index > 0 || undefined}>
            <BoxCard qr={qr} />
          </div>
        ))}
      </div>
      <p className="mt-[0.1in] text-[8pt]">
        Cut along the dashed lines. Each card is 2¼ × 3½ inches, the size of
        a bridge card.
      </p>
    </article>
  );
}
