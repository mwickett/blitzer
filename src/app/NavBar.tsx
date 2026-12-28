"use client";

import {
  UserButton,
  Show,
  SignInButton,
  SignUpButton,
  OrganizationSwitcher,
} from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  House,
  LayoutList,
  Plus,
  UserX,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useLlmFeaturesFlag } from "@/hooks/useFeatureFlag";
import {
  SIGNED_OUT_LINKS,
  activeSection,
  isAppRoute,
  isGameRoute,
  moreLinks,
  signedInLinks,
} from "@/components/marketing/navLinks";

const TABS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/dashboard", label: "Home", icon: House },
  { href: "/games", label: "Games", icon: LayoutList },
  { href: "/circles", label: "Circle", icon: Users },
];

const HEADER_LINK =
  "rounded-full px-3 py-1.5 text-sm font-semibold transition-colors";

function Tab({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "press flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold leading-none",
        active ? "text-brandAccent" : "text-textMuted",
      )}
    >
      <Icon aria-hidden className="h-[22px] w-[22px]" strokeWidth={active ? 2.5 : 2} />
      {label}
    </Link>
  );
}

/** The short footer inside the app; the full one belongs to the public site. */
function AppFooter({ className }: { className?: string }) {
  return (
    <footer
      className={cn(
        "mt-auto px-4 pt-10 pb-6 text-center text-xs leading-relaxed text-textMuted print:hidden",
        className,
      )}
    >
      <p>
        <Link href="/guide" className="underline-offset-2 hover:underline">
          Guide
        </Link>
        {" · "}
        <Link href="/privacy" className="underline-offset-2 hover:underline">
          Privacy
        </Link>
        {" · "}
        <Link href="/terms" className="underline-offset-2 hover:underline">
          Terms
        </Link>
      </p>
      <p className="mt-1">
        An unofficial companion, not affiliated with Dutch Blitz Games Company.
      </p>
    </footer>
  );
}

export default function NavBar({
  children,
  footer,
}: {
  children: ReactNode;
  /** The public site's footer; the signed-in app shows a short one instead. */
  footer?: ReactNode;
}) {
  const pathName = usePathname() ?? "/";
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const llmEnabled = useLlmFeaturesFlag();

  const appLinks = signedInLinks(llmEnabled);
  const more = moreLinks(llmEnabled);
  const section = activeSection(pathName);
  const appRoute = isAppRoute(pathName);
  const gameRoute = isGameRoute(pathName);
  // The four tabs cover these; anything else in the app lives under More.
  const moreActive =
    appRoute && !TABS.some((tab) => tab.href === section) && !gameRoute;

  const wordmark = (
    <span className="font-display text-[22px] font-bold leading-none tracking-[-0.01em] text-brandAccent">
      Blitzer
    </span>
  );

  return (
    <div className="flex min-h-dvh flex-col print:min-h-0">
      <header className="sticky top-0 z-50 w-full border-b border-borderWarm bg-brand/90 pt-[env(safe-area-inset-top)] backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-[52px] w-full max-w-6xl min-w-0 items-center gap-2 px-4 sm:gap-3 md:h-14 md:px-6">
          <Show when="signed-in">
            {gameRoute ? (
              <Link
                href="/games"
                className="press -ml-2 flex h-11 shrink-0 items-center gap-0.5 rounded-full pr-3 pl-1 text-[15px] font-semibold text-brandAccent active:bg-well md:hidden"
              >
                <ChevronLeft aria-hidden className="h-5 w-5" />
                Games
              </Link>
            ) : null}
            <Link
              href="/dashboard"
              aria-label="Blitzer home"
              className={cn(
                "shrink-0 items-center md:mr-3 md:flex",
                gameRoute ? "hidden" : "flex",
              )}
            >
              {wordmark}
            </Link>
          </Show>
          <Show when="signed-out">
            <Link href="/" className="flex shrink-0 items-center md:mr-3">
              {wordmark}
            </Link>
          </Show>
          <nav className="flex items-center gap-1">
            <Show when="signed-in">
              <div className="hidden md:contents">
                {appLinks.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={section === item.href ? "page" : undefined}
                    className={cn(
                      HEADER_LINK,
                      section === item.href
                        ? "bg-well text-brandAccent"
                        : "text-textMuted hover:text-brandAccent",
                    )}
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </Show>
            <Show when="signed-out">
              {SIGNED_OUT_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    HEADER_LINK,
                    section === item.href
                      ? "bg-well text-brandAccent"
                      : "text-textMuted hover:text-brandAccent",
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </Show>
          </nav>
          <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2 lg:gap-3">
            <Show when="signed-in">
              <div className="min-w-0 max-w-[150px] shrink overflow-hidden sm:max-w-[200px] md:max-w-[220px] lg:max-w-none">
                <OrganizationSwitcher
                  hidePersonal
                  afterSelectOrganizationUrl="/dashboard"
                  afterCreateOrganizationUrl="/dashboard"
                />
              </div>
              <Link
                href="/games/new"
                className="ink-key hidden h-10 items-center gap-1.5 rounded-xl px-4 text-sm font-bold md:inline-flex"
              >
                <Plus aria-hidden className="h-4 w-4" strokeWidth={2.5} />
                New game
              </Link>
              <UserButton>
                <UserButton.MenuItems>
                  <UserButton.Link
                    label="Delete account"
                    labelIcon={<UserX className="h-4 w-4" />}
                    href="/account"
                  />
                </UserButton.MenuItems>
              </UserButton>
            </Show>
            <Show when="signed-out">
              <span className="text-sm font-semibold text-textMuted">
                <SignInButton>Sign In</SignInButton>
              </span>
              <span className="text-sm font-semibold text-brandAccent">
                <SignUpButton>Sign Up</SignUpButton>
              </span>
            </Show>
          </div>
        </div>
      </header>
      {/* The shell is the full height; main takes what the bars leave. */}
      <main className="flex flex-1 flex-col">
        {children}
        {appRoute ? (
          <>
            <Show when="signed-in">
              {/* A game page ends on its own pinned action instead. */}
              {gameRoute ? null : <AppFooter />}
            </Show>
            {/* A new game is played right here, above its own pinned action. */}
            {pathName === "/games/new" ? null : (
              <Show when="signed-out">{footer}</Show>
            )}
          </>
        ) : (
          footer
        )}
      </main>

      {!gameRoute && (
        <Show when="signed-in">
          {/* Room for the tab bar, so it never covers the end of a page. */}
          <div
            aria-hidden="true"
            className="h-[calc(3.5rem+env(safe-area-inset-bottom,0px))] shrink-0 md:hidden print:hidden"
          />
          <nav
            aria-label="Main"
            className="fixed inset-x-0 bottom-0 z-50 border-t border-borderWarm bg-brand/95 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur-md md:hidden print:hidden"
          >
            <div className="mx-auto flex max-w-[560px] items-stretch px-1">
              {TABS.slice(0, 2).map((tab) => (
                <Tab key={tab.href} {...tab} active={section === tab.href} />
              ))}
              <div className="flex flex-1 items-center justify-center">
                <Link
                  href="/games/new"
                  aria-label="New game"
                  className="ink-key flex h-11 w-14 items-center justify-center rounded-[14px]"
                >
                  <Plus aria-hidden className="h-6 w-6" strokeWidth={2.5} />
                </Link>
              </div>
              <Tab {...TABS[2]} active={section === TABS[2].href} />
              <Sheet open={isMoreOpen} onOpenChange={setIsMoreOpen}>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    aria-current={moreActive ? "page" : undefined}
                    className={cn(
                      "press flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold leading-none",
                      moreActive ? "text-brandAccent" : "text-textMuted",
                    )}
                  >
                    <Ellipsis
                      aria-hidden
                      className="h-[22px] w-[22px]"
                      strokeWidth={moreActive ? 2.5 : 2}
                    />
                    More
                  </button>
                </SheetTrigger>
                <SheetContent
                  side="bottom"
                  className="rounded-t-[20px] border-borderWarm bg-brand px-3 pt-5"
                >
                  <SheetTitle className="px-3 font-display text-xl font-bold text-brandAccent">
                    More
                  </SheetTitle>
                  <SheetDescription className="sr-only">
                    Other pages in Blitzer
                  </SheetDescription>
                  <ul className="mt-3 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
                    {more.map((item) => (
                      <li
                        key={item.href}
                        className="border-t border-borderSoft first:border-t-0"
                      >
                        <Link
                          href={item.href}
                          onClick={() => setIsMoreOpen(false)}
                          aria-current={
                            section === item.href ? "page" : undefined
                          }
                          className="flex min-h-[52px] items-center justify-between gap-3 px-4 text-base font-semibold text-brandAccent active:bg-well"
                        >
                          {item.label}
                          <ChevronRight
                            aria-hidden
                            className="h-4 w-4 text-[#cdb99c]"
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </SheetContent>
              </Sheet>
            </div>
          </nav>
        </Show>
      )}
    </div>
  );
}
