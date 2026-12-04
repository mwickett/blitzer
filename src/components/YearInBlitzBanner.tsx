import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { isYearOver, yearInBlitzSeason } from "@/lib/scoring/yearInBlitz";

/**
 * From December 20 through January, points players at their Year in Blitz.
 * Outside that season the pages still open by address; nothing links there.
 */
export default function YearInBlitzBanner({
  scope,
  now = new Date(),
}: {
  scope: "player" | "circle";
  now?: Date;
}) {
  const year = yearInBlitzSeason(now);
  if (year === null) return null;
  const soFar = isYearOver(year, now) ? "" : " so far";
  const circle = scope === "circle";

  return (
    <Link
      href={circle ? `/year/${year}/circle` : `/year/${year}`}
      className="mb-4 flex items-center justify-between gap-4 rounded-xl bg-brandAccent p-4 text-brand press hover:bg-brandAccent/95"
    >
      <span className="min-w-0">
        <span className="block text-xs font-semibold uppercase tracking-[0.12em] opacity-75">
          Year in Blitz
        </span>
        <span className="mt-0.5 block font-display text-lg font-bold leading-tight">
          {circle ? `Your Circle's ${year}${soFar}` : `Your ${year} in Dutch Blitz${soFar}`}
        </span>
        <span className="mt-1 block text-sm opacity-80">
          {circle
            ? "Standings, records and named moments, with a picture for the family chat."
            : "Wins, blitzes, your top rival and this year's badges, with a picture to share."}
        </span>
      </span>
      <ArrowRight className="h-5 w-5 shrink-0" aria-hidden />
    </Link>
  );
}
