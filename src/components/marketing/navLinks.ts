export type NavLink = { label: string; href: string };

/**
 * Signed-out visitors previously saw Dashboard and Games links that only
 * bounced them into sign-in. They now get the guide and the auth buttons,
 * which the header renders separately.
 */
export const SIGNED_OUT_LINKS: NavLink[] = [{ label: "Guide", href: "/guide" }];

/** The header's links on a wide screen. */
export function signedInLinks(llmEnabled: boolean): NavLink[] {
  return [
    { label: "Home", href: "/dashboard" },
    { label: "Games", href: "/games" },
    { label: "Circle", href: "/circles" },
    ...(llmEnabled ? [{ label: "Insights", href: "/insights" }] : []),
    { label: "Guide", href: "/guide" },
  ];
}

/**
 * What the phone's "More" tab opens: everything that isn't one of the four
 * tabs. Home, Games, New game and Circle are a thumb away at all times.
 */
export function moreLinks(llmEnabled: boolean): NavLink[] {
  return [
    ...(llmEnabled ? [{ label: "Insights", href: "/insights" }] : []),
    { label: "Badges", href: "/badges" },
    { label: "Year in Blitz", href: "/year" },
    { label: "Join a pickup game", href: "/join" },
    { label: "Guide", href: "/guide" },
    { label: "Printable score sheet", href: "/guide/score-sheet" },
  ];
}

const APP_SECTIONS = [
  "/dashboard",
  "/games",
  "/circles",
  "/insights",
  "/badges",
  "/year",
  "/stats",
  "/account",
  "/join",
];

const under = (path: string, section: string) =>
  path === section || path.startsWith(`${section}/`);

/** Pages of the signed-in app, as opposed to the public site and guide. */
export function isAppRoute(path: string): boolean {
  return APP_SECTIONS.some((section) => under(path, section));
}

/**
 * A game being set up, played or read: the screen belongs to the game, with
 * its own action pinned at the bottom, so the tab bar steps aside.
 */
export function isGameRoute(path: string): boolean {
  if (path === "/games/new") return true;
  return /^\/games\/(?!legacy(?:\/|$))[^/]+(?:\/lobby)?$/.test(path);
}

/** The tab a page belongs to, for the highlighted tab and header link. */
export function activeSection(path: string): string | null {
  if (under(path, "/games")) return "/games";
  if (under(path, "/circles")) return "/circles";
  if (under(path, "/dashboard")) return "/dashboard";
  const section = APP_SECTIONS.find((candidate) => under(path, candidate));
  if (section) return section;
  return under(path, "/guide") ? "/guide" : null;
}
