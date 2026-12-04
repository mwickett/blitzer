import { MarketingCta, SignUpCta } from "@/components/marketing/MarketingCta";

/**
 * Shown under a game to signed-out viewers, who mostly arrive from a shared
 * result: what Blitzer is and how to score their own table. A guest opening
 * their post-game invite gets the account offer that invite made instead.
 */
export default function ScoredWithBlitzer({ invite }: { invite: boolean }) {
  return (
    <aside
      aria-labelledby="scored-with-blitzer"
      className="mx-4 mt-8 rounded-2xl border-[1.5px] border-borderWarm bg-surfaceRaised p-5 text-center sm:mx-auto sm:max-w-md"
    >
      <h2
        id="scored-with-blitzer"
        className="font-display text-2xl font-bold tracking-[-0.018em] text-brandAccent"
      >
        {invite ? "Make your next game count" : "Scored with Blitzer"}
      </h2>
      <p className="mx-auto mt-2 max-w-sm text-balance text-sm text-textBody">
        {invite
          ? "Create a free Blitzer account and your next games will count toward your own stats. Today's scores stay as guest scores."
          : "Nobody at this table had to do the math. Blitzer keeps score for Dutch Blitz on one phone, and it's free."}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        {invite ? (
          <SignUpCta section="guest_invite" redirectTo="/dashboard">
            Create a free account
          </SignUpCta>
        ) : (
          <>
            <SignUpCta section="shared_game" redirectTo="/games/new">
              Start a game
            </SignUpCta>
            <MarketingCta section="shared_game" href="/guide" variant="ghost">
              How it works
            </MarketingCta>
          </>
        )}
      </div>
    </aside>
  );
}
