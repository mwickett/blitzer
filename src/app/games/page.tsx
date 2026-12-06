import type { Metadata } from "next";
import GameList from "@/components/GamesList";
import { getGames } from "@/server/queries/games";
import type { GameListSearchParams } from "@/lib/gameList";
import Link from "next/link";
import { requireSignedIn } from "@/server/pageAuth";

export const metadata: Metadata = { title: "Games — Blitzer" };

export default async function GamesPage({
  searchParams,
}: {
  searchParams: Promise<GameListSearchParams>;
}) {
  await requireSignedIn();
  const page = await getGames(await searchParams);
  return (
    <>
      {page.legacyCount > 0 && (
        <div className="mx-auto w-full max-w-3xl px-4 pt-4">
          <p className="rounded-2xl border-[1.5px] border-borderWarm bg-surfaceSubtle p-3 text-sm text-textBody">
            You have {page.legacyCount}{" "}
            {page.legacyCount === 1 ? "game" : "games"} from before Circles.{" "}
            <Link
              href="/games/legacy"
              className="font-semibold text-brandAccent underline underline-offset-4"
            >
              View legacy games
            </Link>
          </p>
        </div>
      )}
      <GameList page={page} />
    </>
  );
}
