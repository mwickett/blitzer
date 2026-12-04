import Link from "next/link";
import { pageMetadata } from "@/lib/siteMetadata";
import { GuidePageHeader, Prose } from "@/components/marketing/Prose";
import { BoxCards } from "@/components/printables/BoxCards";
import { PrintButton } from "@/components/printables/PrintButton";
import { qrSvg } from "@/components/printables/qr";
import { ScoreSheet } from "@/components/printables/ScoreSheet";

export const metadata = pageMetadata({
  title: "Printable Dutch Blitz score sheet — Blitzer",
  description:
    "A free printable Dutch Blitz score sheet that does the doubling for you, plus a card for the box with a code to score your next game on one phone.",
  path: "/guide/score-sheet",
});

/**
 * On screen the printables are previews, scaled to the column; on paper they
 * print at full size, one to a page, without the site around them.
 */
function Preview({
  printable,
  children,
}: {
  printable: "score_sheet" | "box_cards";
  children: React.ReactNode;
}) {
  return (
    <div
      data-printable={printable}
      className="mt-5 overflow-hidden rounded-lg border-[1.5px] border-borderWarm bg-white p-3 shadow-sm print:mt-0 print:overflow-visible print:rounded-none print:border-0 print:p-0 print:shadow-none"
    >
      <div className="[zoom:0.34] min-[360px]:[zoom:0.4] sm:[zoom:0.8] md:[zoom:0.6] lg:[zoom:0.95] print:[zoom:1]">
        {children}
      </div>
    </div>
  );
}

export default async function ScoreSheetPage() {
  const qr = await qrSvg();

  return (
    <>
      <div className="print:hidden">
        <GuidePageHeader
          title="Printable score sheet"
          intro="A Dutch Blitz score sheet that does the doubling for you, and a card to keep in the box."
        />
        <Prose>
          <p>
            Each round, every player counts the cards they played to the Dutch
            piles and takes off two for every card left in their Blitz pile.
            The doubling is where pencils slow down, so the strip across the
            top of this sheet does it: find the cards left, take off the number
            underneath. It fits four players; print a second sheet for a bigger
            table. The full rules of scoring are in{" "}
            <Link href="/guide/how-scoring-works">how scoring works</Link>.
          </p>
        </Prose>
        <PrintButton printable="score_sheet">Print the score sheet</PrintButton>
      </div>
      <Preview printable="score_sheet">
        <ScoreSheet qr={qr} />
      </Preview>

      <div className="mt-12 print:hidden">
        <Prose>
          <h2>A card for the box</h2>
          <p>
            Six to a page, each the size of a bridge card. Keep one with your
            decks, or tuck one into a Dutch Blitz set you&apos;re giving as a
            gift. Its code opens Blitzer, where one phone scores the game for
            the whole table.
          </p>
        </Prose>
        <PrintButton printable="box_cards">Print cards for the box</PrintButton>
      </div>
      <Preview printable="box_cards">
        <BoxCards qr={qr} />
      </Preview>
    </>
  );
}
