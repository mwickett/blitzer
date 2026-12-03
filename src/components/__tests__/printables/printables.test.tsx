import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Must be named `mock*`: jest.mock factories are hoisted above imports.
const mockCapture = jest.fn();
jest.mock("posthog-js/react", () => ({
  usePostHog: () => ({ capture: mockCapture }),
}));

import {
  BOX_CARDS_PER_PAGE,
  BoxCards,
} from "@/components/printables/BoxCards";
import { PrintButton } from "@/components/printables/PrintButton";
import {
  START_LABEL,
  START_URL,
  qrSvg,
} from "@/components/printables/qr";
import {
  SHEET_PLAYERS,
  SHEET_ROUNDS,
  ScoreSheet,
} from "@/components/printables/ScoreSheet";

const QR = '<svg data-testid="qr" viewBox="0 0 33 33"></svg>';

describe("qrSvg", () => {
  it("points the printables at the start page", () => {
    expect(START_URL).toBe("https://www.blitzer.fun/start");
    expect(START_LABEL).toBe("blitzer.fun/start");
  });

  it("draws a code that scales to its box, in the sheet's ink", async () => {
    const svg = await qrSvg();

    expect(svg).toMatch(/^<svg[^>]* viewBox="0 0 \d+ \d+"/);
    // No fixed size, so the code takes the size of the box it is put in.
    expect(svg).not.toMatch(/<svg[^>]* width=/);
    expect(svg).toContain('stroke="#290806"');
  });
});

describe("ScoreSheet", () => {
  it("does the doubling for every Blitz pile a player can be left with", () => {
    render(<ScoreSheet qr={QR} />);

    const strip = screen.getByRole("table", { name: /The doubling, done/ });
    const [left, takeOff] = within(strip).getAllByRole("row");

    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => Number(cell.textContent));
    expect(cells(left)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(cells(takeOff)).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
  });

  it("has a column group per player and a row per round", () => {
    render(<ScoreSheet qr={QR} />);

    expect(
      screen.getAllByRole("columnheader", { name: /^Player/ }),
    ).toHaveLength(SHEET_PLAYERS);
    expect(screen.getAllByRole("columnheader", { name: /Total/ })).toHaveLength(
      SHEET_PLAYERS,
    );
    const roundNumbers = screen
      .getAllByRole("rowheader")
      .map((header) => header.textContent)
      .filter((text) => /^\d+$/.test(text ?? ""));
    expect(roundNumbers).toEqual(
      Array.from({ length: SHEET_ROUNDS }, (_, round) => String(round + 1)),
    );
  });

  it("explains the scoring and offers the app by its code and address", () => {
    render(<ScoreSheet qr={QR} />);

    expect(
      screen.getByText(/take off 2 for every card left in your Blitz pile/),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId("qr")).toHaveLength(1);
    expect(screen.getByText(START_LABEL)).toBeInTheDocument();
    expect(screen.getByText(/not affiliated with Dutch/)).toBeInTheDocument();
  });
});

describe("BoxCards", () => {
  it("fills a page with cards, read out once", () => {
    const { container } = render(<BoxCards qr={QR} />);

    expect(screen.getAllByText("Scan to start a game")).toHaveLength(
      BOX_CARDS_PER_PAGE,
    );
    expect(screen.getAllByTestId("qr")).toHaveLength(BOX_CARDS_PER_PAGE);
    // The copies stay out of the accessibility tree.
    const grid = screen.getByRole("article", { name: "Cards for the box" })
      .firstElementChild as HTMLElement;
    const hidden = Array.from(grid.children).filter(
      (card) => card.getAttribute("aria-hidden") === "true",
    );
    expect(hidden).toHaveLength(BOX_CARDS_PER_PAGE - 1);
    expect(container).toHaveTextContent("Play to 75; the highest total wins.");
  });
});

describe("PrintButton", () => {
  let print: jest.SpyInstance;
  let printingDuringPrint: string | undefined;

  beforeEach(() => {
    mockCapture.mockReset();
    printingDuringPrint = undefined;
    print = jest.spyOn(window, "print").mockImplementation(() => {
      printingDuringPrint = document.body.dataset.printing;
    });
  });

  afterEach(() => {
    print.mockRestore();
    delete document.body.dataset.printing;
  });

  it("prints its own printable and counts the click", async () => {
    const user = userEvent.setup();
    render(<PrintButton printable="box_cards">Print cards</PrintButton>);

    await user.click(screen.getByRole("button", { name: "Print cards" }));

    expect(print).toHaveBeenCalledTimes(1);
    expect(printingDuringPrint).toBe("box_cards");
    expect(mockCapture).toHaveBeenCalledWith("printable_print_clicked", {
      printable: "box_cards",
    });
  });

  it("lets the page print as a whole again once the dialog closes", async () => {
    const user = userEvent.setup();
    render(<PrintButton printable="score_sheet">Print</PrintButton>);

    await user.click(screen.getByRole("button", { name: "Print" }));
    expect(document.body.dataset.printing).toBe("score_sheet");

    window.dispatchEvent(new Event("afterprint"));
    expect(document.body.dataset.printing).toBeUndefined();
  });

  it("still prints when analytics fails", async () => {
    mockCapture.mockImplementation(() => {
      throw new Error("blocked");
    });
    const user = userEvent.setup();
    render(<PrintButton printable="score_sheet">Print</PrintButton>);

    await user.click(screen.getByRole("button", { name: "Print" }));

    expect(print).toHaveBeenCalledTimes(1);
  });
});
