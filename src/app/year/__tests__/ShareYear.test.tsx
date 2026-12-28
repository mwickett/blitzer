import { act, fireEvent, render, screen } from "@testing-library/react";
import ShareYear from "../ShareYear";

const mockCapture = jest.fn();
jest.mock("posthog-js/react", () => ({
  usePostHog: () => ({ capture: mockCapture }),
}));

const nav = navigator as unknown as Record<string, unknown>;
const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

beforeEach(() => {
  mockCapture.mockReset();
  click.mockClear();
  delete nav.share;
  delete nav.canShare;
  URL.createObjectURL = jest.fn(() => "blob:year-picture");
  URL.revokeObjectURL = jest.fn();
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    blob: () => Promise.resolve(new Blob(["png"], { type: "image/png" })),
  }) as unknown as typeof fetch;
});

function renderShare() {
  return render(
    <ShareYear
      picturePath="/year/2026/picture"
      fileName="blitzer-2026.png"
      shareText="My 2026 in Dutch Blitz, scored with Blitzer."
      label="Share your year"
      alt="Your 2026 in Dutch Blitz"
      scope="player"
      year={2026}
    />,
  );
}

it("shows the picture and shares it through the share sheet", async () => {
  const share = jest.fn().mockResolvedValue(undefined);
  Object.assign(nav, { share, canShare: () => true });
  renderShare();
  expect(screen.getByRole("button", { name: "Share your year" })).toBeDisabled();
  expect(await screen.findByRole("img", { name: "Your 2026 in Dutch Blitz" })).toHaveAttribute(
    "src",
    "blob:year-picture",
  );
  expect(global.fetch).toHaveBeenCalledWith("/year/2026/picture");

  fireEvent.click(screen.getByRole("button", { name: "Share your year" }));
  await screen.findByRole("button", { name: "Shared" });
  const shared = share.mock.calls[0][0];
  expect(shared.files[0].name).toBe("blitzer-2026.png");
  expect(shared.text).toBe("My 2026 in Dutch Blitz, scored with Blitzer. https://www.blitzer.fun");
  expect(mockCapture).toHaveBeenCalledWith("year_in_blitz_shared", {
    scope: "player",
    year: 2026,
    method: "image",
  });
});

it("saves the picture where the device can't share files", async () => {
  Object.assign(nav, { share: jest.fn(), canShare: () => false });
  renderShare();
  fireEvent.click(await screen.findByRole("button", { name: "Save the picture" }));
  await screen.findByRole("button", { name: "Saved" });
  expect(click).toHaveBeenCalledTimes(1);
  expect(nav.share).not.toHaveBeenCalled();
  expect(mockCapture).toHaveBeenCalledWith("year_in_blitz_shared", {
    scope: "player",
    year: 2026,
    method: "download",
  });
});

it("counts nothing when the share sheet is closed", async () => {
  const share = jest.fn().mockRejectedValue(new DOMException("closed", "AbortError"));
  Object.assign(nav, { share, canShare: () => true });
  renderShare();
  await screen.findByRole("img");
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Share your year" })); });
  expect(share).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Share your year" })).toBeInTheDocument();
  expect(screen.queryByText(/Couldn't/)).not.toBeInTheDocument();
  expect(mockCapture).not.toHaveBeenCalled();
});

it("says so when the picture can't be drawn", async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 }) as unknown as typeof fetch;
  renderShare();
  expect(await screen.findByText(/Couldn't draw the picture/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Share your year" })).toBeDisabled();
});
