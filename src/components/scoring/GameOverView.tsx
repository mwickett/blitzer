"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { type PlayerWithScore, type RoundData } from "./types";
import { type GameStats } from "@/lib/scoring/gameStats";
import { RoundHistoryTable } from "./RoundHistoryTable";
import { Scoreboard } from "./Scoreboard";
import { StickyAction } from "./StickyAction";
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
  /** The page's share button, pinned beside the rematch. */
  share?: ReactNode;
  /** Records, badges and the story, straight after the result. */
  spotlight?: ReactNode;
  /** Tag, note and photos, after the charts. */
  extras?: ReactNode;
  /**
   * Set for a game kept only on this phone: its own pinned buttons, in place
   * of everything that needs the game to be on the server.
   */
  phoneActions?: ReactNode;
  /** Why the last of those actions didn't work. */
  phoneError?: string;
}

/** Spreads are averages, so they can carry one decimal place. */
function formatSpread(value: number) {
  return `${value > 0 ? "+" : ""}${Number.isInteger(value) ? value : value.toFixed(1)}`;
}

const count = (value: number, one: string, many: string) =>
  `${value} ${value === 1 ? one : many}`;

function Figure({
  value,
  label,
  detail,
  tone,
}: {
  value: ReactNode;
  label: string;
  detail?: ReactNode;
  tone?: "gain" | "loss";
}) {
  return (
    <div className="bg-white px-3.5 py-3.5">
      <div className="eyebrow">{label}</div>
      <div
        className={`figure mt-2 text-[26px] ${
          tone === "gain"
            ? "text-gain"
            : tone === "loss"
              ? "text-loss"
              : "text-brandAccent"
        }`}
      >
        {value}
      </div>
      {detail && (
        <div className="mt-1.5 text-xs leading-tight text-textMuted [overflow-wrap:anywhere]">
          {detail}
        </div>
      )}
    </div>
  );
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
  share,
  spotlight,
  extras,
  phoneActions,
  phoneError,
}: GameOverViewProps) {
  const posthog = usePostHog();
  const [isRematching, setIsRematching] = useState(false);
  const [rematchError, setRematchError] = useState<string | null>(null);
  const rematching = useRef(false);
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
  const runnerUp = Math.max(
    ...players
      .filter((player) => player.id !== winner.id)
      .map((player) => player.score),
  );
  const margin = Number.isFinite(runnerUp) ? winner.score - runnerUp : 0;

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

  const showRematch = canEdit && canRematch;

  return (
    <div className="view-enter">
      {/* The result, on the one dark card in the app */}
      <div className="mx-4 rounded-[20px] bg-brandAccent px-5 pt-4 pb-5 text-brand shadow-[0_3px_0_#000]">
        <p className="eyebrow text-[#d9b99b]">
          Game over · {count(stats.roundsPlayed, "round", "rounds")} ·{" "}
          {players.length} players
          {winThreshold !== 75 && ` · first to ${winThreshold}`}
        </p>
        <div className="mt-4 flex items-center gap-4">
          <PlayerMark
            name={winner.name}
            color={winner.color}
            label={winner.mark}
            size="lg"
            className="shadow-[0_0_0_2px_#fff7ea]"
          />
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[32px] font-bold leading-[1.05] tracking-[-0.02em] hyphens-auto [overflow-wrap:anywhere] sm:text-[38px]">
              {winner.name} wins
            </h2>
            <p className="mt-1.5 text-[15px] font-semibold text-[#e9d3b8]">
              {winner.score} points
              {margin > 0 && `, ${margin} clear`}
            </p>
          </div>
        </div>
      </div>

      <GameHighlights
        highlights={highlights}
        namedMoments={namedMoments}
        players={players}
      />

      {spotlight}

      <section className="pt-6">
        <h3 className="px-4 pb-2 font-display text-xl font-bold tracking-[-0.01em] text-brandAccent">
          Final standings
        </h3>
        <Scoreboard
          className="mx-4"
          players={players}
          winThreshold={winThreshold}
          winnerId={winner.id}
          note={(player) =>
            `${count(stats.roundWins[player.id] ?? 0, "round win", "round wins")} · ${count(stats.blitzCounts[player.id] ?? 0, "blitz", "blitzes")}`
          }
        />
      </section>

      <section className="pt-6">
        <h3 className="px-4 pb-2 font-display text-xl font-bold tracking-[-0.01em] text-brandAccent">
          By the numbers
        </h3>
        <div className="mx-4 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-borderSoft">
          <Figure label="Rounds played" value={stats.roundsPlayed} />
          <Figure label="Total blitzes" value={stats.totalBlitzes} />
          <Figure
            label="Biggest round"
            tone="gain"
            value={`+${stats.biggestRound.delta}`}
            detail={`${stats.biggestRound.playerName} · round ${stats.biggestRound.roundNumber}`}
          />
          <Figure
            label="Worst round"
            tone="loss"
            value={`${stats.worstRound.delta}`.replace("-", "−")}
            detail={`${stats.worstRound.playerName} · round ${stats.worstRound.roundNumber}`}
          />
          {stats.widestRound && stats.finalSpread !== null && (
            <>
              <Figure
                label="Widest round"
                value={formatSpread(stats.widestRound.range)}
                detail={`${stats.widestRound.playerName} vs the field · round ${stats.widestRound.roundNumber}`}
              />
              <Figure
                label="Final spread"
                value={formatSpread(stats.finalSpread)}
                detail="Leader vs the field’s average"
              />
            </>
          )}
        </div>
      </section>

      {/* Round history: choose a round to fix it */}
      <div className="pt-6">
        <RoundHistoryTable
          players={players}
          rounds={rounds}
          onEditRound={onEditRound}
        />
      </div>

      {rounds.length > 0 && (
        <section className="pt-6">
          <h3 className="px-4 font-display text-xl font-bold tracking-[-0.01em] text-brandAccent">
            How it unfolded
          </h3>
          <GraphCarousel
            context="game_over"
            graphNames={[
              "score_progression",
              "hot_cold",
              "round_mvps",
              "blitz_pile",
            ]}
            labels={["Scores", "Hot/cold", "MVPs", "Blitz"]}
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
        </section>
      )}

      {extras}

      {canEdit && !phoneActions && (
        <GuestInvites
          gameId={gameId}
          guests={players.filter((player) => player.isGuest)}
          winnerId={winner.id}
        />
      )}

      {canEdit && !phoneActions && (
        <div className="px-4 pt-5 text-center">
          <button
            type="button"
            disabled={isRematching}
            onClick={() => {
              try {
                posthog.capture("game_over_back_to_games");
              } catch {
                // Navigation stays available if analytics is unavailable.
              }
              onBackToGames();
            }}
            className="press min-h-11 rounded-full px-4 text-sm font-semibold text-textMuted underline-offset-4 active:bg-well hover:underline"
          >
            Back to games
          </button>
        </div>
      )}

      {/* Spectators get a read-only result: sharing, but no rematch */}
      {phoneActions ? (
        <StickyAction
          notice={
            phoneError && (
              <p role="alert" className="mb-2 text-sm text-loss">
                {phoneError}
              </p>
            )
          }
        >
          {phoneActions}
        </StickyAction>
      ) : showRematch ? (
        <StickyAction
          notice={
            rematchError && (
              <p role="alert" className="mb-2 text-sm text-loss">
                {rematchError}
              </p>
            )
          }
        >
          <button
            type="button"
            onClick={handleRematch}
            disabled={isRematching}
            className="ink-key flex min-h-14 min-w-0 flex-1 items-center justify-center gap-2 rounded-[14px] px-4 text-[17px] font-bold"
          >
            <RotateCcw aria-hidden className="h-[18px] w-[18px]" />
            {isRematching ? "Dealing…" : "Play again"}
          </button>
          {share}
        </StickyAction>
      ) : (
        share && <div className="flex justify-center px-4 pt-6">{share}</div>
      )}
    </div>
  );
}
