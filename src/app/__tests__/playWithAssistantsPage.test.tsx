import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Page, { metadata } from "@/app/guide/play-with-claude-and-chatgpt/page";
import sitemap from "@/app/sitemap";

describe("/guide/play-with-claude-and-chatgpt", () => {
  it("gives both assistants the production connector address", () => {
    const { container } = render(<Page />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Play with Claude or ChatGPT" }),
    ).toBeInTheDocument();
    // The marketing home page deep-links to these anchors.
    expect(container.querySelector("#claude")).not.toBeNull();
    expect(container.querySelector("#chatgpt")).not.toBeNull();
    expect(screen.getAllByText("https://www.blitzer.fun/mcp")).toHaveLength(2);
  });

  it("promises only what the connector does", () => {
    const { container } = render(<Page />);
    const copy = container.textContent ?? "";

    // One person scores the whole table, as in the app.
    expect(copy).toMatch(/one person keeps score for everyone/i);
    // Pickup games can't be created over the connector.
    expect(copy).toMatch(/new games started by voice are Circle games/i);
    // The tools can't delete anything.
    expect(copy).toMatch(/cannot\s+delete games/i);
    expect(copy).not.toMatch(/everyone (enters|scores) their own/i);
  });

  it("copies the address", async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<Page />);

    fireEvent.click(screen.getAllByRole("button", { name: "Copy" })[0]);

    expect(writeText).toHaveBeenCalledWith("https://www.blitzer.fun/mcp");
    await waitFor(() =>
      expect(screen.getByText("Address copied")).toBeInTheDocument(),
    );
  });

  it("is a listed guide page that shares as itself", () => {
    expect(metadata.alternates?.canonical).toBe(
      "/guide/play-with-claude-and-chatgpt",
    );
    expect(sitemap().map((entry) => entry.url)).toContain(
      "https://www.blitzer.fun/guide/play-with-claude-and-chatgpt",
    );
  });
});
