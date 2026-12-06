import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireSignedIn } from "@/server/pageAuth";
import { getPickupLobbyForParticipant } from "@/server/queries/lobbies";
import { MAX_PICKUP_PLAYERS, isLobbyExpired } from "@/lib/lobbies";
import { ACCENT_COLORS } from "@/lib/scoring/colors";
import { playerMarkLabels } from "@/lib/scoring/playerMarks";
import { PlayerMark } from "@/components/scoring/PlayerMark";
import { LobbyControls } from "./LobbyControls";
import { LobbyQrCode } from "./LobbyQrCode";

function normalizeBaseUrl(value: string) {
  const withProtocol = /^https?:\/\//.test(value) ? value : `https://${value}`;
  return new URL(withProtocol).origin;
}

/**
 * The join URL is scanned by someone who is signed out, so it has to land on
 * the domain Clerk is configured for. `VERCEL_URL` is the per-deployment host
 * (`blitzer-<hash>.vercel.app`) and is always set on Vercel — reading it first
 * would send every production QR to a host auth doesn't work on. It is only
 * useful for previews, where there is no canonical domain.
 */
async function getTrustedBaseUrl() {
  const configuredUrl =
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_ENV === "production"
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL
      : process.env.VERCEL_URL);
  if (configuredUrl) return normalizeBaseUrl(configuredUrl);

  if (process.env.NODE_ENV === "development") {
    const requestHeaders = await headers();
    const host = requestHeaders.get("host") ?? "localhost:3000";
    const hostname = host.split(":")[0];
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `http://${host}`;
    }
  }

  return "https://www.blitzer.fun";
}

export default async function PickupLobbyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSignedIn();
  const { id } = await params;
  const [game, baseUrl] = await Promise.all([
    getPickupLobbyForParticipant(id),
    getTrustedBaseUrl(),
  ]);

  if (!game) redirect("/games");
  if (game.startedAt || !game.joinToken) redirect(`/games/${game.id}`);

  const joinUrl = `${baseUrl}/join/${game.joinToken}`;
  const currentPlayer = game.players.find(
    (player) => player.user?.clerk_user_id === session.userId,
  );
  const isHost = game.hostUserId === currentPlayer?.userId;
  const isFull = game.players.length >= MAX_PICKUP_PLAYERS;
  const expired = isLobbyExpired(game.createdAt);

  const names = game.players.map(
    (player) => player.user?.username ?? player.guestUser?.name ?? "Player",
  );
  const labels = playerMarkLabels(names);
  const openSeats = expired
    ? 0
    : Math.min(2, MAX_PICKUP_PLAYERS - game.players.length);

  return (
    <div className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-[560px] px-4 pt-5">
        <p className="eyebrow">Pickup game · First to {game.winThreshold}</p>
        <h1 className="mt-1 font-display text-[28px] font-bold leading-tight text-brandAccent">
          Scan to sit down
        </h1>

        <div className="mt-4 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
          <div className="flex justify-center px-4 pt-4 pb-3">
            <LobbyQrCode joinUrl={joinUrl} />
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-borderSoft px-4 py-3">
            <p className="text-xs leading-snug text-textMuted">
              <span className="eyebrow block">Or enter the code</span>
              <span className="mt-1 block">at blitzer.fun/join</span>
            </p>
            <p className="ph-no-capture figure text-[28px] tracking-[0.14em] text-brandAccent">
              {game.joinCode}
            </p>
          </div>

          {expired ? (
            <p className="border-t border-borderSoft bg-well px-4 py-3 text-sm text-textMuted">
              This lobby has expired, so nobody new can join. The host can still
              start with everyone already at the table.
            </p>
          ) : (
            isFull && (
              <p className="border-t border-borderSoft bg-well px-4 py-3 text-sm text-textMuted">
                The table is full at {MAX_PICKUP_PLAYERS} players.
              </p>
            )
          )}
        </div>

        <h2 className="eyebrow mt-6">
          At the table ({game.players.length} of {MAX_PICKUP_PLAYERS})
        </h2>
        <ul className="mt-2 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
          {game.players.map((player, index) => (
            <li
              key={player.id}
              className="flex items-center gap-3 border-t border-borderSoft px-4 py-2.5 first:border-t-0"
            >
              <PlayerMark
                name={names[index]}
                label={labels[index]}
                imageUrl={player.user?.avatarUrl}
                color={ACCENT_COLORS[index % ACCENT_COLORS.length].value}
              />
              <span className="min-w-0 flex-1 truncate font-semibold text-brandAccent">
                {names[index]}
              </span>
              {player.userId === game.hostUserId && (
                <span className="eyebrow">Host</span>
              )}
              {player.guestId && <span className="eyebrow">Guest</span>}
            </li>
          ))}
          {Array.from({ length: openSeats }, (_, index) => (
            <li
              key={`open-${index}`}
              aria-hidden="true"
              className="flex items-center gap-3 border-t border-borderSoft px-4 py-2.5"
            >
              <span className="h-[42px] w-[30px] shrink-0 -rotate-[4deg] rounded-md border-[1.5px] border-dashed border-borderWarm" />
              <span className="text-sm text-textMuted">Open seat</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="min-h-6 flex-1" />
      <LobbyControls
        gameId={game.id}
        joinUrl={joinUrl}
        isHost={isHost}
        canStart={game.players.length >= 2}
      />
    </div>
  );
}
