"use client";

import Link from "next/link";
import { Show, SignUpButton } from "@clerk/nextjs";
import { usePostHog } from "posthog-js/react";
import { cn } from "@/lib/utils";

export type CtaVariant = "primary" | "ghost" | "inverse" | "inverseGhost";

const BASE =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border-[1.5px] px-7 py-3.5 text-[17px] font-bold transition-colors";

const VARIANTS: Record<CtaVariant, string> = {
  primary: "bg-brandAccent border-brandAccent text-brand hover:bg-brandAccent/90",
  ghost: "bg-transparent border-brandAccent text-brandAccent hover:bg-brandAccent/10",
  inverse: "bg-brand border-brand text-brandAccent hover:bg-brand/90",
  inverseGhost: "bg-transparent border-[#7a4038] text-brand hover:bg-white/10",
};

export function MarketingCta({
  section,
  href,
  variant = "primary",
  children,
}: {
  section: string;
  href: string;
  variant?: CtaVariant;
  children: React.ReactNode;
}) {
  const posthog = usePostHog();

  return (
    <Link
      href={href}
      className={cn(BASE, VARIANTS[variant])}
      onClick={() =>
        posthog?.capture("marketing_cta_clicked", {
          section,
          destination: href,
        })
      }
    >
      {children}
    </Link>
  );
}

/**
 * A sign-up button for a visitor the page already knows is signed out. The
 * click is counted under `section` before Clerk takes over, so PostHog can
 * join it to the `user_signed_up` that follows once the browser identifies.
 * New and returning players alike land on `redirectTo`.
 */
export function SignUpCta({
  section,
  redirectTo,
  variant = "primary",
  children,
}: {
  section: string;
  redirectTo: string;
  variant?: CtaVariant;
  children: React.ReactNode;
}) {
  const posthog = usePostHog();

  return (
    <SignUpButton
      forceRedirectUrl={redirectTo}
      signInForceRedirectUrl={redirectTo}
    >
      <button
        type="button"
        className={cn(BASE, VARIANTS[variant])}
        onClick={() => {
          try {
            posthog?.capture("marketing_cta_clicked", {
              section,
              destination: "sign-up",
            });
          } catch {
            // Analytics must not stand between a visitor and signing up.
          }
        }}
      >
        {children}
      </button>
    </SignUpButton>
  );
}

/**
 * The start-game CTA differs by auth state: a signed-out visitor signs up
 * and lands in a new game, a signed-in one goes straight to /games/new.
 * Clerk's <Show> renders exactly one branch at runtime.
 */
export function StartGameCta({
  section,
  variant = "primary",
  children = "Start a game",
}: {
  section: string;
  variant?: CtaVariant;
  children?: React.ReactNode;
}) {
  return (
    <>
      <Show when="signed-out">
        <SignUpCta section={section} redirectTo="/games/new" variant={variant}>
          {children}
        </SignUpCta>
      </Show>
      <Show when="signed-in">
        <MarketingCta section={section} href="/games/new" variant={variant}>
          {children}
        </MarketingCta>
      </Show>
    </>
  );
}
