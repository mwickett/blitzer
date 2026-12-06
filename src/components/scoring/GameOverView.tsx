"use client";

import { useMemo, useRef, useState } from "react";
import { type PlayerWithScore, type RoundData } from "./types";
import { type GameStats } from "@/lib/scoring/gameStats";
import { RoundHistoryTable } from "./RoundHistoryTable";
import { RaceTrack } from "./RaceTrack";
import { GraphCarousel } from "./GraphCarousel";
import { ScoreProgressionCard } from "./graphs/ScoreProgressionCard";
import { HotColdCard } from "./graphs/HotColdCard";
import { RoundMvpsCard } from "./graphs/RoundMvpsCard";
import { BlitzPileCard } from "./graphs/BlitzPileCard";
import { buildRoundGraphSeries } from "./roundGraphSeries";
import { GameHighlights } from "./GameHighlights";
import { GuestInvites } from "./GuestInvites";
import { PlayerMark } from "./PlayerMark";
import { findGameHighlights } from "@/lib/scoring/gameHighlights";
import { findNamedMoments } from "@/lib/scoring/namedMoments";
import { usePostHog } from "posthog-js/react";

interface GameOverViewProps {
  gameId: string;
  winner: PlayerWithScore;
  players: PlayerWithScore[];
  stats: GameStats;
  rounds: RoundData[];
  winThreshold: number;
  onEditRound?: (roundIndex: number) => void;
  onRematch: () => Promise<void> | void;
  onBackToGames: () => void;
  /** When false, render as a read-only spectator view (no member actions) */
  canEdit?: boolean;
  canRematch?: boolean;
}

/** Spreads are averages, so they can carry one decimal place. */
function formatSpread(value: number) {
  return `${value > 0 ? "+" : ""}${Number.isInteger(value) ? value : value.toFixed(1)}`;
}

export function GameOverView({
  gameId,
  winner,
  players,
  stats,
  rounds,
  winThreshold,
  onEditRound,
  onRematch,
  onBackToGames,
  canEdit = true,
  canRematch = true,
}: GameOverViewProps) {
  const posthog = usePostHog();
  const [isRematching, setIsRematching] = useState(false);
  const [rematchError, setRematchError] = useState<string | null>(null);
  const rematching = useRef(false);
  const sorted = [...players].sort((a, b) => b.score - a.score);
  const { scoresByRound, deltasByRound, blitzByRound, scoredByRound } = useMemo(
    () => buildRoundGraphSeries(players, rounds),
    [players, rounds],
  );
  const highlights = useMemo(
    () =>
      findGameHighlights({
        players,
        winnerId: winner.id,
        scoresByRound,
        deltasByRound,
        blitzByRound,
      }),
    [players, winner.id, scoresByRound, deltasByRound, blitzByRound],
  );
  const namedMoments = useMemo(
    () =>
      findNamedMoments({
        players,
        winnerId: winner.id,
        scoresByRound,
        winThreshold,
      }),
    [players, winner.id, scoresByRound, winThreshold],
  );
  const handleRematch = async () => {
    if (rematching.current) return;
    rematching.current = true;
    setIsRematching(true);
    setRematchError(null);
    try {
      posthog.capture("game_over_rematch", { player_count: players.length });
    } catch {
      // Optional analytics must not prevent creating the next game.
    }
    try {
      await onRematch();
      // Keep the successful action disabled until the new game opens.
    } catch {
      rematching.current = false;
      setIsRematching(false);
      setRematchError("Unable to create the rematch. Please try again.");
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="text-center py-4 border-b border-[#f0e6d2]">
        <h2 className="font-display text-[28px] font-bold tracking-[-0.02em] text-[#290806]">Game Complete</h2>
        <div className="text-xs text-[#8b5e3c] mt-1">
          {stats.roundsPlayed} rounds · {players.length} players
        </div>
      </div>

      {/* Winner card */}
      <div className="mx-4 mt-4 mb-3 flex flex-col items-center rounded-2xl border-[1.5px] border-[#e6d7c3] bg-white p-5 text-center">
        <PlayerMark
          name={winner.name}
          color={winner.color}
          label={winner.mark}
          size="lg"
        />
        <div className="mt-3 text-xs font-bold uppercase tracking-[0.08em] text-[#8b5e3c]">
          Winner
        </div>
        <div className="w-full min-w-0 hyphens-auto [overflow-wrap:anywhere] font-display text-[26px] sm:text-[34px] font-bold leading-tight tracking-[-0.02em] text-[#290806]">
          {winner.name}
        </div>
        <div className="text-base font-semibold text-[#8b5e3c]">
          {winner.score} points
        </div>
      </div>

      <GameHighlights
        highlights={highlights}
        namedMoments={namedMoments}
        players={players}
      />

      {/* Final race position + retrospective graphs (kept from between-rounds) */}
      {rounds.length > 0 && (
        <>
          <div className="px-4 pt-1 pb-2">
            <RaceTrack players={players} winThreshold={winThreshold} />
          </div>
          <GraphCarousel
            context="game_over"
            graphNames={[
              "score_progression",
              "hot_cold",
              "round_mvps",
              "blitz_pile",
            ]}
          >
            <ScoreProgressionCard
              players={players}
              scoresByRound={scoresByRound}
              winThreshold={winThreshold}
            />
            <HotColdCard players={players} deltasByRound={deltasByRound} />
            <RoundMvpsCard
              players={players}
              deltasByRound={deltasByRound}
              scoredByRound={scoredByRound}
            />
            <BlitzPileCard players={players} blitzByRound={blitzByRound} />
          </GraphCarousel>
        </>
      )}

      {/* Final standings */}
      <ol className="mx-4 rounded-2xl border-[1.5px] border-[#e6d7c3] bg-white px-3.5">
        {sorted.map((player, i) => (
          <li
            key={player.id}
            className="flex items-center gap-3 border-t border-[#efe3d0] py-3 first:border-t-0"
          >
            <span className="w-3.5 shrink-0 font-display text-base font-semibold text-[#8b5e3c]">
              {i + 1}
            </span>
            <PlayerMark
              name={player.name}
              color={player.color}
              label={player.mark}
            />
            <div className="min-w-0 flex-1">
              <div className="[overflow-wrap:anywhere] text-base font-bold leading-tight text-[#290806]">
                {player.name}
              </div>
              <div className="mt-0.5 text-xs text-[#8b5e3c]">
                {stats.roundWins[player.id] ?? 0} round win
                {(stats.roundWins[player.id] ?? 0) !== 1 ? "s" : ""} ·{" "}
                {stats.blitzCounts[player.id] ?? 0} blitz
                {(stats.blitzCounts[player.id] ?? 0) !== 1 ? "es" : ""}
              </div>
            </div>
            <div
              className={`shrink-0 font-display text-[28px] font-bold leading-none ${
                player.score < 0 ? "text-[#b91c1c]" : "text-[#290806]"
              }`}
            >
              {player.score}
            </div>
          </li>
        ))}
      </ol>

      {/* Game stats grid */}
      <div className="mx-4 mt-4 grid grid-cols-2 gap-2">
        <div className="bg-white border-[1.5px] border-[#e6d7c3] rounded-2xl p-3 text-center">
          <div className="font-display text-2xl font-bold text-[#290806]">
            {stats.roundsPlayed}
          </div>
          <div className="text-[11px] font-semibold text-[#8b5e3c] uppercase tracking-wider mt-0.5">
            Rounds Played
          </div>
        </div>
        <div className="bg-white border-[1.5px] border-[#e6d7c3] rounded-2xl p-3 text-center">
          <div className="font-display text-2xl font-bold text-[#2a6517]">
            +{stats.biggestRound.delta}
          </div>
          <div className="text-[11px] font-semibold text-[#8b5e3c] uppercase tracking-wider mt-0.5">
            Biggest Round
          </div>
          <div className="text-xs text-[#8b5e3c]">
            {stats.biggestRound.playerName} · R{stats.biggestRound.roundNumber}
          </div>
        </div>
        <div className="bg-white border-[1.5px] border-[#e6d7c3] rounded-2xl p-3 text-center">
          <div className="font-display text-2xl font-bold text-[#b91c1c]">
            {stats.worstRound.delta}
          </div>
          <div className="text-[11px] font-semibold text-[#8b5e3c] uppercase tracking-wider mt-0.5">
            Worst Round
          </div>
          <div className="text-xs text-[#8b5e3c]">
            {stats.worstRound.playerName} · R{stats.worstRound.roundNumber}
          </div>
        </div>
        <div className="bg-white border-[1.5px] border-[#e6d7c3] rounded-2xl p-3 text-center">
          <div className="font-display text-2xl font-bold text-[#290806]">
            {stats.totalBlitzes}
          </div>
          <div className="text-[11px] font-semibold text-[#8b5e3c] uppercase tracking-wider mt-0.5">
            Total Blitzes
          </div>
        </div>
        {stats.widestRound && stats.finalSpread !== null && (
          <>
            <div className="bg-white border-[1.5px] border-[#e6d7c3] rounded-2xl p-3 text-center">
              <div className="font-display text-2xl font-bold text-[#290806]">
                {formatSpread(stats.widestRound.range)}
              </div>
              <div className="text-[11px] font-semibold text-[#8b5e3c] uppercase tracking-wider mt-0.5">
                Widest Round
              </div>
              <div className="text-xs text-[#8b5e3c]">
                {stats.widestRound.playerName} vs the field · R
                {stats.widestRound.roundNumber}
              </div>
            </div>
            <div className="bg-white border-[1.5px] border-[#e6d7c3] rounded-2xl p-3 text-center">
              <div className="font-display text-2xl font-bold text-[#290806]">
                {formatSpread(stats.finalSpread)}
              </div>
              <div className="text-[11px] font-semibold text-[#8b5e3c] uppercase tracking-wider mt-0.5">
                Final Spread
              </div>
              <div className="text-xs text-[#8b5e3c]">
                Leader vs the field&rsquo;s average
              </div>
            </div>
          </>
        )}
      </div>

      {/* Round history — tap to edit */}
      <div className="pt-4 pb-2">
        <RoundHistoryTable
          players={players}
          rounds={rounds}
          onEditRound={onEditRound}
        />
      </div>

      {canEdit && (
        <GuestInvites
          gameId={gameId}
          guests={players.filter((player) => player.isGuest)}
          winnerId={winner.id}
        />
      )}

      {/* Actions — participating editors only; spectators get a read-only result */}
      {canEdit && (
        <div className="px-4 pt-5 pb-6 space-y-2">
          {rematchError && <p role="alert" className="text-sm text-destructive">{rematchError}</p>}
          {canRematch && (
            <button
              onClick={handleRematch}
              disabled={isRematching}
              className="w-full py-3.5 rounded-xl text-[15px] font-bold bg-[#290806] text-white hover:bg-[#3d1a0a] press cursor-pointer"
            >
              {isRematching ? "Creating rematch…" : "New Game with Same Players"}
            </button>
          )}
          <button
            disabled={isRematching}
            onClick={() => {
              try {
                posthog.capture("game_over_back_to_games");
              } catch {
                // Navigation stays available if analytics is unavailable.
              }
              onBackToGames();
            }}
            className="w-full py-3 rounded-xl text-[13px] font-semibold border-[1.5px] border-[#e6d7c3] bg-white text-[#8b5e3c] hover:bg-[#faf5ed] transition-colors cursor-pointer"
          >
            Back to Games
          </button>
        </div>
      )}
    </div>
  );
}
