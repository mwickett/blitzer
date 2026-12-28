import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import PostHogClient from "@/app/posthog";
import { pageMetadata } from "@/lib/siteMetadata";
import { captureServerEvent } from "@/server/telemetry";
import { FactsRow } from "@/components/marketing/FactsRow";
import {
  MarketingCta,
  StartGameCta,
} from "@/components/marketing/MarketingCta";

/*
 * Where the printed score sheet and box card send a phone. It repeats the
 * home page's offer for one table, so it stays out of search results.
 */
export const metadata: Metadata = {
  ...pageMetadata({
    title: "Score this Dutch Blitz game on one phone — Blitzer",
    description:
      "One person enters each round for the whole table. Blitzer does the minus-twos, keeps the totals and calls the winner.",
    path: "/start",
  }),
  robots: { index: false, follow: true },
};

const STEPS = [
  {
    title: "Type everyone's names",
    body: "Up to eight players. You don't need an account to start.",
  },
  {
    title: "Enter each round",
    body: "Cards played and cards left in each Blitz pile. Blitzer does the rest.",
  },
  {
    title: "Save it if you want to",
    body: "A free account keeps the game and starts your stats.",
  },
];

export default async function StartPage() {
  const { userId } = await auth();

  if (userId) {
    // A signed-in scan never renders this page, so the visit is counted here.
    captureServerEvent(PostHogClient(), {
      distinctId: userId,
      event: "start_link_opened",
    });
    redirect("/games/new");
  }

  return (
    // A <div>, not a <main>: NavBar.tsx already provides the one <main>.
    <div className="flex flex-1 flex-col bg-brand px-6 py-12 md:py-16">
      <div className="mx-auto w-full max-w-md text-center">
        <Image
          src="/img/blitzer-logo.png"
          width={300}
          height={300}
          alt=""
          priority
          className="mx-auto mb-5 h-auto w-[72px]"
        />
        <h1 className="text-balance font-display text-4xl font-bold leading-[1.05] tracking-[-0.018em] text-brandAccent">
          Score this game on one phone
        </h1>
        <p className="mt-4 text-[17px] leading-relaxed text-textBody">
          One person enters each round for the whole table. Blitzer does the
          minus-twos, keeps the totals and calls the winner.
        </p>

        <ol className="mt-8 space-y-3 text-left">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="flex gap-4 rounded-xl border-[1.5px] border-borderWarm bg-surfaceRaised p-4"
            >
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brandAccent font-display text-base font-bold text-brand"
              >
                {index + 1}
              </span>
              <div>
                <p className="font-semibold text-brandAccent">{step.title}</p>
                <p className="mt-0.5 text-[15px] leading-snug text-textBody">
                  {step.body}
                </p>
              </div>
            </li>
          ))}
        </ol>

        {/* Stacked so both buttons are a thumb's width on a phone. */}
        <div className="mt-8 grid gap-3">
          <StartGameCta section="start_page" />
          <MarketingCta
            section="start_page"
            href="/guide/how-scoring-works"
            variant="ghost"
          >
            How scoring works
          </MarketingCta>
        </div>

        <FactsRow className="mt-8 justify-center" />
      </div>
    </div>
  );
}
