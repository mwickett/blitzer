import type { Metadata } from "next";
import Link from "next/link";
import { getDashboard } from "@/server/queries/stats";
import { getHomeTableForViewer } from "@/server/queries/gameList";
import { requireSignedIn } from "@/server/pageAuth";
import YearInBlitzBanner from "@/components/YearInBlitzBanner";
import CircleCtaSection from "./_components/CircleCtaSection";
import DashboardGrid from "./_components/DashboardGrid";
import { HomeTable } from "./_components/HomeTable";

export const metadata: Metadata = { title: "Home — Blitzer" };

export default async function Dashboard() {
  const { orgId, userId } = await requireSignedIn();
  const [{ stats, layout }, table] = await Promise.all([
    getDashboard(),
    getHomeTableForViewer({ userId, orgId }),
  ]);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pt-4 md:px-6 md:pt-6">
      <div className="mb-6 md:max-w-xl">
        <HomeTable table={table} hasGames={stats.games.gamesCount > 0} />
      </div>
      <CircleCtaSection />
      {stats.games.gamesCount > 0 ? <YearInBlitzBanner scope="player" /> : null}
      <DashboardGrid
        stats={stats}
        initialLayout={layout}
        heading={
          <>
            <h1 className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-brandAccent">
              Your stats
            </h1>
            <p className="mt-0.5 text-sm text-textMuted">
              Across every Circle and pickup game.
              {orgId ? (
                <>
                  {" "}
                  <Link
                    href="/circles"
                    className="font-semibold text-brandAccent underline underline-offset-4"
                  >
                    Circle standings
                  </Link>
                </>
              ) : null}
            </p>
          </>
        }
      />
    </section>
  );
}
