import type { Metadata } from "next";
import Link from "next/link";
import { isSignedIn, requireSignedIn } from "@/server/pageAuth";
import { getNewGameRoster } from "@/server/queries/newGameRoster";
import { getPickupHost } from "@/server/queries/preferences";
import CircleGameSetup from "./CircleGameSetup";
import { PhoneGameClaim } from "./PhoneGameClaim";
import { PickupGameSetup } from "./PickupGameSetup";
import { SignedOutGame } from "./SignedOutGame";

export const metadata: Metadata = { title: "New game — Blitzer" };

/**
 * One screen to a game. With an active Circle it opens on the Circle's
 * table; without one, or with `?type=pickup`, on a pickup lobby. The two
 * are a toggle apart instead of a page that only asks which one.
 *
 * Signed out, it scores a whole game on this phone. Signing up comes back
 * here with `?save=<token>`, and PhoneGameClaim moves that game into the new
 * account.
 */
export default async function NewGamePage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; save?: string }>;
}) {
  const { type, save } = await searchParams;
  // A Circle game needs an account; anything else can start without one.
  if (type !== "circle" && !(await isSignedIn())) return <SignedOutGame />;
  const { orgId, userId } = await requireSignedIn();

  if (type === "circle" && !orgId)
    return (
      <div className="mx-auto w-full max-w-md px-4 py-10 text-center">
        <p className="font-display text-xl font-bold text-brandAccent">
          Circle games need an active Circle.
        </p>
        <p className="mt-3 text-sm text-textMuted">
          <Link href="/circles/setup" className="font-semibold underline underline-offset-4">
            Set up a Circle
          </Link>{" "}
          or{" "}
          <Link
            href="/games/new?type=pickup"
            className="font-semibold underline underline-offset-4"
          >
            start a pickup game
          </Link>{" "}
          instead.
        </p>
      </div>
    );

  if (type === "pickup" || !orgId) {
    const host = await getPickupHost(userId);
    return (
      <PhoneGameClaim saveToken={save}>
        <PickupGameSetup hasCircle={!!orgId} host={host} />
        {!orgId && (
          <p className="mx-auto max-w-[560px] px-4 pt-2 pb-6 text-center text-sm text-textMuted">
            Play with the same people often?{" "}
            <Link
              href="/circles/setup"
              className="font-semibold underline underline-offset-4"
            >
              Set up a Circle
            </Link>{" "}
            and your table is one tap away.
          </p>
        )}
      </PhoneGameClaim>
    );
  }

  const roster = await getNewGameRoster(orgId, userId);
  return (
    <PhoneGameClaim saveToken={save}>
      <CircleGameSetup {...roster} />
    </PhoneGameClaim>
  );
}
