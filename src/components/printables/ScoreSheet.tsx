import { QrCode } from "./QrCode";
import { START_LABEL } from "./qr";

export const SHEET_PLAYERS = 4;
export const SHEET_ROUNDS = 14;
/** Blitz cards a player can be left holding. */
const BLITZ_PILE = Array.from({ length: 11 }, (_, left) => left);
const COLUMNS = [
  { sign: "+", label: "Played" },
  { sign: "−", label: "Take off" },
  { sign: "=", label: "Round" },
  { sign: "", label: "Total" },
];

const INK = "border-[#290806]";
const RULE = "border-[#290806]/35";

/** A blank to write on. */
function Blank({ width }: { width: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block border-b ${INK} align-baseline`}
      style={{ width }}
    />
  );
}

/**
 * A one-page sheet for up to four players, sized to print on US Letter and
 * A4. The strip at the top does the doubling: find the cards left in a
 * Blitz pile and take off the number under it.
 */
export function ScoreSheet({ qr }: { qr: string }) {
  return (
    <article
      aria-label="Dutch Blitz score sheet"
      className="w-[7.2in] bg-white text-[10pt] leading-snug text-[#290806]"
    >
      <header className="flex items-start justify-between gap-[0.25in]">
        <div>
          <p className="text-[8pt] font-semibold uppercase tracking-[0.16em]">
            Blitzer
          </p>
          <h2 className="font-display text-[22pt] font-bold leading-tight">
            Dutch Blitz score sheet
          </h2>
          <p className="mt-[0.08in]">
            Date <Blank width="1.3in" /> &nbsp; Playing to <Blank width="0.5in" />{" "}
            (75 is standard)
          </p>
        </div>
        <div className="flex items-center gap-[0.12in]">
          <p className="w-[1.55in] text-right text-[8pt] leading-snug">
            Skip the pencil next time: scan to score the game on one phone.
            <span className="mt-[0.04in] block font-semibold">{START_LABEL}</span>
          </p>
          <QrCode svg={qr} className="h-[0.85in] w-[0.85in]" />
        </div>
      </header>

      <table className="mt-[0.18in] w-full table-fixed border-collapse text-center text-[9pt]">
        <caption className="mb-[0.05in] caption-top text-left text-[8.5pt]">
          <span className="font-semibold">The doubling, done:</span> find the
          cards left in a Blitz pile, then take off the number under it.
        </caption>
        <tbody>
          <tr>
            <th
              scope="row"
              className={`w-[1.15in] border ${RULE} px-[0.06in] text-left font-semibold`}
            >
              Blitz pile left
            </th>
            {BLITZ_PILE.map((left) => (
              <td key={left} className={`border ${RULE} py-[0.03in]`}>
                {left}
              </td>
            ))}
          </tr>
          <tr>
            <th
              scope="row"
              className={`border ${RULE} px-[0.06in] text-left font-semibold`}
            >
              Take off
            </th>
            {BLITZ_PILE.map((left) => (
              <td key={left} className={`border ${RULE} py-[0.03in] font-bold`}>
                {left * 2}
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      <table className="mt-[0.2in] w-full table-fixed border-collapse text-center">
        <colgroup>
          <col className="w-[0.45in]" />
          {Array.from({ length: SHEET_PLAYERS * COLUMNS.length }, (_, i) => (
            <col key={i} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <td className="border-0" />
            {Array.from({ length: SHEET_PLAYERS }, (_, player) => (
              <th
                key={player}
                scope="colgroup"
                colSpan={COLUMNS.length}
                className={`border-x-2 border-t-2 ${INK} px-[0.06in] pb-[0.04in] pt-[0.16in] text-left text-[8pt] font-normal`}
              >
                Player <Blank width="0.95in" />
              </th>
            ))}
          </tr>
          <tr className="text-[7pt] leading-tight">
            <th
              scope="col"
              className={`border ${RULE} py-[0.04in] font-semibold`}
            >
              Round
            </th>
            {Array.from({ length: SHEET_PLAYERS }, (_, player) =>
              COLUMNS.map((column, index) => (
                <th
                  key={`${player}-${column.label}`}
                  scope="col"
                  className={`border-b border-t ${RULE} ${
                    index === 0
                      ? `border-l-2 ${INK}`
                      : index === COLUMNS.length - 1
                        ? `border-l ${RULE} border-r-2 ${INK}`
                        : `border-l ${RULE}`
                  } py-[0.04in] font-semibold`}
                >
                  {column.sign ? (
                    <span className="block text-[8pt]">{column.sign}</span>
                  ) : (
                    <span className="block text-[8pt]">&nbsp;</span>
                  )}
                  {column.label}
                </th>
              )),
            )}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: SHEET_ROUNDS }, (_, round) => (
            <tr key={round} className="h-[0.44in]">
              <th
                scope="row"
                className={`border ${RULE} text-[9pt] font-semibold`}
              >
                {round + 1}
              </th>
              {Array.from({ length: SHEET_PLAYERS }, (_, player) =>
                COLUMNS.map((column, index) => (
                  <td
                    key={`${player}-${column.label}`}
                    className={`border-b ${RULE} ${
                      index === 0
                        ? `border-l-2 ${INK}`
                        : index === COLUMNS.length - 1
                          ? `border-l ${RULE} border-r-2 ${INK} bg-[#290806]/[0.06]`
                          : `border-l ${RULE}`
                    } ${round === SHEET_ROUNDS - 1 ? `border-b-2 ${INK}` : ""}`}
                  />
                )),
              )}
            </tr>
          ))}
        </tbody>
      </table>

      <footer className="mt-[0.14in] text-[8pt] leading-snug">
        <p>
          <span className="font-semibold">Each round:</span> count the cards
          you played to the Dutch piles in the middle, then take off 2 for
          every card left in your Blitz pile. Add the round to your total. Play
          rounds until someone reaches 75 (or your target); the highest total
          wins.
        </p>
        <p className="mt-[0.06in] text-[7pt] opacity-75">
          Blitzer is an unofficial companion app, not affiliated with Dutch
          Blitz Games Company. For more players, print a second sheet.
        </p>
      </footer>
    </article>
  );
}
