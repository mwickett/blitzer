import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCatalogue } from "@/components/BadgeShelf";
import { requireSignedIn } from "@/server/pageAuth";
import { BADGE_GAMES_WINDOW, getMyBadges } from "@/server/queries/badges";

export const metadata: Metadata = {
  title: "Badges — Blitzer",
  description: "Every Blitzer badge and how to earn it.",
};

export default async function BadgesPage() {
  await requireSignedIn();
  const badges = await getMyBadges();
  const earned = badges.filter((b) => b.count > 0).length;

  return (
    <section className="mx-auto w-full max-w-2xl px-4 pt-4 md:pt-8">
      <h1 className="font-display text-[30px] font-bold leading-none tracking-[-0.02em] text-brandAccent">
        Badges
      </h1>
      <p className="mt-2 text-sm leading-snug text-textMuted">
        {earned} of {badges.length} earned. Badges come from your finished
        games, Circle and pickup alike, counting your latest{" "}
        {BADGE_GAMES_WINDOW}.{" "}
        <Link
          href="/dashboard"
          className="font-semibold text-brandAccent underline underline-offset-4"
        >
          Back to your stats
        </Link>
      </p>
      <div className="mt-6">
        <BadgeCatalogue badges={badges} />
      </div>
    </section>
  );
}
