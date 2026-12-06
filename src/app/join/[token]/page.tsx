import { auth } from "@clerk/nextjs/server";
import { SignInButton, SignUpButton } from "@clerk/nextjs";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getPickupLobbyByToken } from "@/server/queries/lobbies";
import { MAX_PICKUP_PLAYERS, isLobbyExpired, isLobbyOpen } from "@/lib/lobbies";
import { Button } from "@/components/ui/button";
import { JoinLobbyButton } from "./JoinLobbyButton";

function LobbyUnavailable({ reason }: { reason: string }) {
  return (
    <div className="mx-auto w-full max-w-[420px] px-4 pt-8 pb-10">
      <p className="eyebrow">Pickup game</p>
      <h1 className="mt-1 font-display text-[28px] font-bold leading-tight text-brandAccent">
        Lobby unavailable
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-textBody">{reason}</p>
      <Link
        href="/join"
        className="paper-key mt-5 flex h-11 items-center justify-center rounded-xl text-sm font-bold"
      >
        Enter a different code
      </Link>
    </div>
  );
}

export default async function JoinLobbyPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [game, { userId }] = await Promise.all([
    getPickupLobbyByToken(token),
    auth(),
  ]);

  if (!game || !isLobbyOpen(game))
    return (
      <LobbyUnavailable
        reason={
          game && isLobbyExpired(game.createdAt)
            ? "This pickup lobby has expired. Ask the host to start a new one."
            : "This pickup lobby is invalid or has already started."
        }
      />
    );

  // An existing player following their own link belongs back in the lobby,
  // even once the table is full — so this runs before the capacity check.
  if (
    userId &&
    game.players.some((player) => player.user?.clerk_user_id === userId)
  )
    redirect(`/games/${game.id}/lobby`);

  if (game.players.length >= MAX_PICKUP_PLAYERS)
    return (
      <LobbyUnavailable
        reason={`This pickup game is full at ${MAX_PICKUP_PLAYERS} players.`}
      />
    );

  const returnUrl = `/join/${token}`;
  return (
    <div className="mx-auto w-full max-w-[420px] px-4 pt-8 pb-10">
      <p className="eyebrow">Pickup game · First to {game.winThreshold}</p>
      <h1 className="mt-1 font-display text-[28px] font-bold leading-tight text-brandAccent">
        {game.host?.username
          ? `Join ${game.host.username}'s game`
          : "Join this pickup game"}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-textBody">
        {game.players.length}{" "}
        {game.players.length === 1 ? "player is" : "players are"} waiting.
        Joining does not add you to a Circle.
      </p>
      <div className="mt-5">
        {userId ? (
          <JoinLobbyButton token={token} />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-textBody">
              Sign in or create a Blitzer account, then confirm that you want to
              join.
            </p>
            <SignInButton forceRedirectUrl={returnUrl}>
              <Button className="h-[52px] w-full text-base">Sign in</Button>
            </SignInButton>
            <SignUpButton forceRedirectUrl={returnUrl}>
              <Button className="h-[52px] w-full text-base" variant="outline">
                Create account
              </Button>
            </SignUpButton>
          </div>
        )}
      </div>
    </div>
  );
}
