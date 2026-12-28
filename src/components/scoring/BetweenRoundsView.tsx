"use client";

import { useMemo, type ReactNode } from "react";
import { usePostHog } from "posthog-js/react";
import { Scoreboard } from "./Scoreboard";
import { RoundHistoryTable } from "./RoundHistoryTable";
import { StickyAction } from "./StickyAction";
import { GraphCarousel } from "./GraphCarousel";
import { ScoreProgressionCard } from "./graphs/ScoreProgressionCard";
import { HotColdCard } from "./graphs/HotColdCard";
import { WinProbabilityCard } from "./graphs/WinProbabilityCard";
import { RoundMvpsCard } from "./graphs/RoundMvpsCard";
import { BlitzPileCard } from "./graphs/BlitzPileCard";
import { buildRoundGraphSeries } from "./roundGraphSeries";
import { RoundRecap } from "./RoundRecap";
import { type PlayerWithScore, type RoundData } from "./types";
import { type PredictionProfilesByPlayer } from "@/lib/scoring/probability";
import {
  computeGameSituation,
  type GameSituation,
} from "@/lib/stats/gameSituation";

interface BetweenRoundsViewProps {
  /** Set only when the spoken round recap is enabled for this viewer. */
  recapGameId?: string;
  players: PlayerWithScore[];
  rounds: RoundData[];
  winThreshold: number;
  nextRoundNumber: number;
  onEnterScores: () => void;
  onEditRound?: (roundIndex: number) => void;
  disabled?: boolean;
  showNextRound?: boolean;
  /** When false, render as a read-only spectator view (no entry/edit actions) */
  canEdit?: boolean;
  predictionProfiles?: PredictionProfilesByPlayer;
  /** Tag, note and photos, kept above the pinned action. */
  extras?: ReactNode;
  /** The offer to keep a phone-only game, under the scoreboard. */
  saveOffer?: ReactNode;
}

/** The standings in one line, the way someone at the table would say it. */
function headline(situation: GameSituation): string {
  const leaders = situation.players.filter((player) => player.place === 1);
  if (!situation.roundsPlayed || leaders.length === 0) {
    return `First to ${situation.winThreshold} wins`;
  }
  if (leaders.length === 1) {
    return situation.leadMargin > 0
      ? `${leaders[0].name} leads by ${situation.leadMargin}`
      : `${leaders[0].name} leads`;
  }
  const level = leaders[0].total;
  if (leaders.length === 2) {
    return `${leaders[0].name} and ${leaders[1].name} are level on ${level}`;
  }
  return `${leaders.length} players are level on ${level}`;
}

export function BetweenRoundsView({
  recapGameId,
  players,
  rounds,
  winThreshold,
  nextRoundNumber,
  onEnterScores,
  onEditRound,
  disabled = false,
  showNextRound = true,
  canEdit = true,
  predictionProfiles,
  extras,
  saveOffer,
}: BetweenRoundsViewProps) {
  const posthog = usePostHog();

  const handleEnterScores = () => {
    try {
      posthog.capture("scoring_enter_next_round", {
        round_number: nextRoundNumber,
      });
    } catch {
      // Optional analytics must not prevent score entry.
    }
    onEnterScores();
  };

  // Any new or corrected round makes an earlier recap stale.
  const recapKey = rounds.map((round) => `${round.id}:${round.revision}`).join(",");

  const series = useMemo(
    () => buildRoundGraphSeries(players, rounds),
    [players, rounds],
  );
  const {
    scoresByRound,
    deltasByRound,
    roundSamplesByPlayer,
    blitzByRound,
    scoredByRound,
  } = series;
  const situation = useMemo(
    () =>
      computeGameSituation(
        { players, scoresByRound, deltasByRound, blitzByRound },
        winThreshold,
        false,
      ),
    [players, scoresByRound, deltasByRound, blitzByRound, winThreshold],
  );
  // The headline already says who leads; the lines under it add the rest.
  const story = situation.summary.slice(1, 3).join(" ");

  return (
    <div className="view-enter">
      <header className="px-4 pt-1 pb-4">
        <p className="eyebrow">
          {rounds.length === 0
            ? "Before round 1"
            : `After round ${rounds.length}`}{" "}
          · First to {winThreshold}
        </p>
        <h2 className="mt-2 font-display text-[28px] font-bold leading-[1.1] tracking-[-0.02em] text-brandAccent [overflow-wrap:anywhere]">
          {headline(situation)}
        </h2>
        {story && (
          <p className="mt-1.5 text-sm leading-snug text-textBody">{story}</p>
        )}
      </header>

      <Scoreboard
        className="mx-4"
        players={players}
        winThreshold={winThreshold}
        scoresByRound={scoresByRound}
      />

      {saveOffer}

      {recapGameId && canEdit && (
        <RoundRecap key={recapKey} gameId={recapGameId} roundsPlayed={rounds.length} />
      )}

      {/* Round history: the edit affordance is members only */}
      <div className="pt-6">
        <RoundHistoryTable
          players={players}
          rounds={rounds}
          onEditRound={canEdit ? onEditRound : undefined}
          disabled={disabled}
        />
      </div>

      {rounds.length > 0 && (
        <section className="pt-6">
          <h3 className="px-4 font-display text-xl font-bold tracking-[-0.01em] text-brandAccent">
            The game so far
          </h3>
          <GraphCarousel
            context="between_rounds"
            graphNames={[
              "score_progression",
              "hot_cold",
              "round_mvps",
              "blitz_pile",
              "win_probability",
            ]}
            labels={["Scores", "Hot/cold", "MVPs", "Blitz", "Odds"]}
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
            <WinProbabilityCard
              players={players}
              roundsPlayed={rounds.length}
              winThreshold={winThreshold}
              deltasByPlayer={deltasByRound}
              predictionProfiles={predictionProfiles}
              roundSamplesByPlayer={roundSamplesByPlayer}
            />
          </GraphCarousel>
        </section>
      )}

      {extras}

      {/* The next round stays under the thumb: members only */}
      {canEdit && showNextRound && (
        <StickyAction>
          <button
            type="button"
            onClick={handleEnterScores}
            disabled={disabled}
            className="ink-key flex min-h-14 w-full items-center justify-center rounded-[14px] px-4 text-[17px] font-bold"
          >
            Enter round {nextRoundNumber}
          </button>
        </StickyAction>
      )}
    </div>
  );
}
