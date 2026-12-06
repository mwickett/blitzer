import { ScoringShell } from "@/components/scoring/ScoringShell";
import { getGameById } from "@/server/queries/games";
import { getPredictionProfilesForGame } from "@/server/queries/predictionProfiles";
import { getScoreEntryMode } from "@/server/queries/preferences";
import { getTagSuggestions } from "@/server/queries/gameTags";
import { getCircleRecordsForOrg } from "@/server/queries/circleRecords";
import { GameRecordsHeld } from "@/components/CircleRecords";
import { getBadgesForUser } from "@/server/queries/badges";
import { GameBadgesEarned } from "@/components/BadgeShelf";
import { badgesEarnedInGame } from "@/lib/scoring/badges";
import { notFound, redirect } from "next/navigation";
import transformGameData from "@/lib/gameLogic";
import {
  ACCENT_COLORS,
  resolvePlayerColor,
  assignColorsToPlayers,
} from "@/lib/scoring/colors";
import { playerMarkLabels } from "@/lib/scoring/playerMarks";
import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { cache, Suspense } from "react";
import { describeGameForSharing } from "@/lib/gameShare";
import { isLlmFeaturesEnabled } from "@/featureFlags";
import GameStory, { GameStorySkeleton } from "./GameStory";
import GameNote from "./GameNote";
import GameTag from "./GameTag";
import ShareResult from "./ShareResult";
import KeyMoments from "./KeyMoments";
import { isKeyMomentStorageConfigured } from "@/server/keyMoments";
import ScoredWithBlitzer from "./ScoredWithBlitzer";

// The share tags and the page read the same game once per request.
const loadGame = cache(getGameById);

type GameViewProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ invite?: string | string[] }>;
};

/**
 * Chat apps preview a shared game from these tags: who won or leads, under
 * the game's own address, with the recap picture from opengraph-image.tsx.
 * No images are set here, so Next uses that picture for X's card as well.
 * Game pages are for the people sent the link, so search engines are asked
 * not to list them.
 */
export async function generateMetadata(
  props: Pick<GameViewProps, "params">,
): Promise<Metadata> {
  const { id } = await props.params;
  const game = await loadGame(id);
  if (!game || (game.kind === "PICKUP" && !game.startedAt)) {
    return { title: "Game — Blitzer", robots: { index: false } };
  }
  const { title, description } = describeGameForSharing(game);
  const path = `/games/${game.id}`;
  return {
    title: `${title} — Blitzer`,
    description,
    alternates: { canonical: path },
    robots: { index: false },
    openGraph: {
      type: "website",
      locale: "en_US",
      siteName: "Blitzer",
      url: path,
      title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      site: "@blitzerfun",
      title,
      description,
    },
  };
}

export default async function GameView(props: GameViewProps) {
  const params = await props.params;
  const { invite } = (await props.searchParams) ?? {};

  // Parallelize independent async calls — they don't depend on each other
  const [gameData, { userId, orgId }] = await Promise.all([
    loadGame(params.id),
    auth(),
  ]);

  if (!gameData) {
    notFound();
  }

  const game = gameData;

  const isPickupPlayer =
    !!userId &&
    game.kind === "PICKUP" &&
    game.players.some((player) => player.user?.clerk_user_id === userId);
  if (game.kind === "PICKUP" && !game.startedAt) {
    if (isPickupPlayer) redirect(`/games/${game.id}/lobby`);
    notFound();
  }

  const displayScores = transformGameData(game);

  // Final totals also keep games written by older finalizers editable when
  // their persisted completion flag disagrees with the score history.
  const isFinished = displayScores.some((s) => s.isWinner);

  // calculate the current round number
  const currentRoundNumber = game.rounds.length + 1;

  // Resolve accent colors for all players
  const playerColorInputs = game.players.map((p) => ({
    id: p.id,
    resolvedColor: resolvePlayerColor({
      gameColor: p.accentColor ?? null,
      userDefault: p.user?.accentColor ?? null,
    }),
  }));
  const colorAssignments = assignColorsToPlayers(playerColorInputs);

  // Build PlayerWithScore array for the new scoring shell
  // DisplayScores.id is the participant's userId or guestId (stable ID from gameLogic.ts)
  const marks = playerMarkLabels(displayScores.map((ds) => ds.username));
  const scoringPlayers = displayScores.map((ds, index) => {
    const gamePlayer = game.players.find(
      (p) => p.userId === ds.id || p.guestId === ds.id,
    );
    return {
      id: ds.id,
      name: ds.username,
      color:
        colorAssignments[gamePlayer?.id ?? ds.id] ?? ACCENT_COLORS[0].value,
      mark: marks[index],
      isGuest: ds.isGuest,
      userId: gamePlayer?.userId ?? undefined,
      guestId: gamePlayer?.guestId ?? undefined,
      score: ds.total,
    };
  });
  // Circle members (authenticated + same active circle) can enter scores and
  // edit rounds. Everyone else — non-members, public shared links — gets a
  // read-only spectator view of the same scoring UI.
  const isCircleMember =
    !!userId && !!game.organizationId && game.organizationId === orgId;
  const canEdit = isCircleMember || isPickupPlayer;
  // Stories show to any flagged viewer of a finished game; recaps to players.
  // Members see which Circle records this game set.
  const showRecords =
    isFinished && isCircleMember && game.kind === "CIRCLE" && !!orgId;
  // Players see the badges this game earned them for the first time.
  const viewerPlayerId = isFinished
    ? game.players.find((p) => !!userId && p.user?.clerk_user_id === userId)
        ?.userId
    : undefined;
  const [
    predictionProfiles,
    llmEnabled,
    entryMode,
    tagSuggestions,
    records,
    badges,
  ] = await Promise.all([
    isCircleMember && !isFinished && game.rounds.length > 0
      ? getPredictionProfilesForGame(game, { userId, orgId })
      : {},
    !!userId && (isFinished || canEdit) && isLlmFeaturesEnabled(),
    userId && canEdit ? getScoreEntryMode(userId) : ("cards" as const),
    userId && canEdit ? getTagSuggestions(userId, game.organizationId) : [],
    showRecords ? getCircleRecordsForOrg(orgId) : [],
    viewerPlayerId ? getBadgesForUser(viewerPlayerId) : [],
  ]);
  const showStory = isFinished && llmEnabled;

  return (
    <section className="mx-auto w-full max-w-3xl pt-4 pb-6">
      <ScoringShell
        gameId={game.id}
        currentRoundNumber={currentRoundNumber}
        players={scoringPlayers}
        winThreshold={game.winThreshold}
        isFinished={isFinished}
        winnerId={displayScores.find((s) => s.isWinner)?.id}
        endedAt={game.endedAt?.toISOString()}
        canEdit={canEdit}
        recapEnabled={!isFinished && canEdit && llmEnabled}
        canRematch={game.kind === "CIRCLE"}
        sharedScoring={game.kind === "PICKUP"}
        entryMode={entryMode}
        predictionProfiles={predictionProfiles}
        spotlight={
          <>
            <GameRecordsHeld
              records={records.filter((record) => record.gameId === game.id)}
            />
            <GameBadgesEarned badges={badgesEarnedInGame(badges, game.id)} />
            {showStory && userId ? (
              <Suspense fallback={<GameStorySkeleton />}>
                <GameStory game={game} viewerId={userId} />
              </Suspense>
            ) : null}
          </>
        }
        extras={
          <section
            aria-label="About this game"
            className="mx-4 mt-6 hidden overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white has-[>:not(template)]:block [&>*+*]:border-t [&>*+*]:border-borderSoft"
          >
            <GameTag
              gameId={game.id}
              tag={game.tag}
              canEdit={canEdit}
              suggestions={tagSuggestions}
            />
            <GameNote gameId={game.id} note={game.note} canEdit={canEdit} />
            {isKeyMomentStorageConfigured() ? (
              <Suspense fallback={null}>
                <KeyMoments
                  gameId={game.id}
                  viewerId={userId}
                  canUpload={canEdit}
                  rounds={game.rounds.map((r) => ({ id: r.id, round: r.round }))}
                />
              </Suspense>
            ) : null}
          </section>
        }
        share={
          isFinished ? (
            <ShareResult
              gameId={game.id}
              winnerName={
                displayScores.find((s) => s.isWinner)?.username ?? ""
              }
            />
          ) : undefined
        }
        rounds={game.rounds.map((r) => ({
          id: r.id,
          revision: r.revision,
          scores: r.scores.map((s) => ({
            userId: s.userId,
            guestId: s.guestId,
            blitzPileRemaining: s.blitzPileRemaining,
            totalCardsPlayed: s.totalCardsPlayed,
            typedScore: s.typedScore,
          })),
        }))}
      />
      {/* Last, so a shared game reads through before the pitch. */}
      {userId ? null : <ScoredWithBlitzer invite={invite === "1"} />}
    </section>
  );
}
