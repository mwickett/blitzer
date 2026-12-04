import { render, screen } from "@testing-library/react";
import YearInBlitzBanner from "../YearInBlitzBanner";

const at = (iso: string) => new Date(iso);

describe("Year in Blitz banner", () => {
  it("waits for December 20", () => {
    const { container } = render(
      <YearInBlitzBanner scope="player" now={at("2026-12-19T18:00:00Z")} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("points players at their year so far before it ends", () => {
    render(<YearInBlitzBanner scope="player" now={at("2026-12-20T18:00:00Z")} />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/year/2026");
    expect(link).toHaveTextContent("Your 2026 in Dutch Blitz so far");
  });

  it("points Circles at their finished year in January", () => {
    render(<YearInBlitzBanner scope="circle" now={at("2027-01-15T18:00:00Z")} />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/year/2026/circle");
    expect(link).toHaveTextContent("Your Circle's 2026");
    expect(link).not.toHaveTextContent("so far");
  });

  it("is gone in February", () => {
    const { container } = render(
      <YearInBlitzBanner scope="circle" now={at("2027-02-01T18:00:00Z")} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
