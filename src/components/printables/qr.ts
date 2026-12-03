import { toString } from "qrcode";
import { SITE_URL } from "@/lib/siteMetadata";

/** Where the printables' codes go: a game for signed-in players, else a pitch. */
export const START_PATH = "/start";
export const START_URL = `${SITE_URL}${START_PATH}`;
/** The same address, short enough to type from paper. */
export const START_LABEL = "blitzer.fun/start";

/**
 * The code as SVG markup, drawn on the server so a printed page needs no
 * script. It scales to its box: the markup has a viewBox and no size.
 */
export function qrSvg(url: string = START_URL): Promise<string> {
  return toString(url, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#290806", light: "#ffffff" },
  });
}
