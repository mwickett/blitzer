import { useMemo } from "react";
import { useRaceForecast } from "./useRaceForecast";
import { type PlayerWithScore } from "../types";
import { ChartCard } from "./ChartCard";
import {
  type ForecastRange,
  type PlayerForecast,
  type RaceForecast,
  type ForecastRoundSample,
  type PredictionProfilesByPlayer,
} from "@/lib/scoring/probability";

interface WinProbabilityCardProps {
  players: PlayerWithScore[];
  roundsPlayed: number;
  winThreshold: number;
  deltasByPlayer?: Record<string, number[]>;
  predictionProfiles?: PredictionProfilesByPlayer;
  roundSamplesByPlayer?: Record<string, ForecastRoundSample[]>;
}

export function WinProbabilityCard({
  players,
  roundsPlayed,
  winThreshold,
  deltasByPlayer,
  predictionProfiles,
  roundSamplesByPlayer,
}: WinProbabilityCardProps) {
  const { forecast, status, containerRef } = useRaceForecast({
    players: players.map((p) => ({ id: p.id, score: p.score, roundsPlayed })),
    winThreshold,
    deltasByPlayer,
    options: { predictionProfiles, roundSamplesByPlayer },
  });

  const sorted = useMemo(
    () =>
      forecast
        ? [...players].sort(
            (a, b) =>
              (forecast.players[b.id]?.winProbability ?? 0) -
              (forecast.players[a.id]?.winProbability ?? 0),
          )
        : players,
    [players, forecast],
  );

  if (!forecast) {
    return (
      <ChartCard
        ref={containerRef}
        title="Win Probability"
        subtitle={
          <span role="status">
            {status === "insufficient"
              ? "Available after 3 rounds"
              : status === "loading"
                ? "Calculating forecast…"
                : "Forecast unavailable. You can keep scoring."}
          </span>
        }
      />
    );
  }

  const topPlayerId = sorted[0]?.id;
  const topNextThreat = getTopNextThreat(sorted, forecast);
  const topBlitzThreat = getTopBlitzThreat(sorted, forecast);
  const topSwingThreat = getTopSwingThreat(sorted, forecast);

  return (
    <ChartCard
      ref={containerRef}
      title="Win Probability"
      subtitle={getSubtitle(roundsPlayed, forecast)}
    >
      <div className="space-y-2.5">
        {sorted.map((player) => {
          const playerForecast = forecast.players[player.id];
          const pct = playerForecast?.winProbability ?? 0;
          return (
            <div key={player.id}>
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <span className="min-w-0 truncate font-semibold text-brandAccent">
                  {player.name}
                </span>
                <span className="shrink-0 truncate text-xs text-textMuted">
                  {getPlayerLabel(playerForecast, player.id === topPlayerId)} ·{" "}
                  {getWinningRoundText(playerForecast)}
                </span>
              </div>
              <div className="mt-1 h-6 overflow-hidden rounded-[7px] bg-well">
                <div
                  className="flex h-full min-w-[38px] items-center justify-end rounded-[7px] pr-2 text-[13px] font-bold tabular-nums text-white"
                  style={{
                    width: `${Math.max(pct, 8)}%`,
                    backgroundColor: player.color,
                  }}
                >
                  {pct}%
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 border-t border-borderSoft pt-3">
        <div className="eyebrow mb-2.5">Race Outlook</div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
          <OutlookStat
            label="Likely ending"
            value={formatRoundRange(forecast.gameEndRound) ?? "Wide open"}
          />
          <OutlookStat
            label="Next-round danger"
            value={topNextThreat ? `${topNextThreat.pct}%` : "None"}
            detail={topNextThreat?.player.name}
          />
          <OutlookStat
            label="Blitz-out path"
            // Without everyone's cards the forecast can't tell who blitzes.
            value={
              !forecast.usesMechanicsModel
                ? "—"
                : topBlitzThreat
                  ? `${topBlitzThreat.pct}%`
                  : "None"
            }
            detail={topBlitzThreat?.player.name}
          />
          <OutlookStat
            label="20+ pt swing"
            value={topSwingThreat ? `${topSwingThreat.pct}%` : "Quiet"}
            detail={topSwingThreat?.player.name}
          />
        </div>
        {forecast.unresolvedProbability > 0 && (
          <div className="mt-2.5 text-xs text-textMuted">
            {forecast.unresolvedProbability}% still open after the forecast
            window
          </div>
        )}
        {forecast.usesHistoricalData && (
          <div className="mt-2.5 text-xs text-textMuted">
            History-backed from {forecast.historicalSampleCount} prior player
            scores
          </div>
        )}
      </div>

      <div className="mt-auto pt-3 text-center text-[11px] text-textMuted">
        Monte Carlo simulation · {getModelNote(forecast)}
      </div>
    </ChartCard>
  );
}

function formatRoundRange(range: ForecastRange | null): string | null {
  if (!range) return null;
  if (range.p25 === range.p75) return `R${range.median}`;
  return `R${range.p25}-R${range.p75}`;
}

function getWinningRoundText(playerForecast?: PlayerForecast): string {
  if (
    playerForecast &&
    playerForecast.winProbability === 0 &&
    playerForecast.winningRound
  ) {
    return "tail path under 1%";
  }
  const roundText = formatRoundRange(playerForecast?.winningRound ?? null);
  return roundText ? `wins around ${roundText}` : "needs a long path";
}

function getPlayerLabel(
  playerForecast: PlayerForecast | undefined,
  isTopPlayer: boolean,
): string {
  if (!playerForecast || playerForecast.winProbability === 0)
    return "Long shot";
  if (playerForecast.nextRoundBlitzWinProbability >= 10) {
    return "Blitz-out threat";
  }
  if (playerForecast.nextRoundWinProbability >= 25) return "Can close now";
  if (playerForecast.nextRoundWinProbability >= 10) return "Next-round threat";
  if (playerForecast.nextRoundSwingProbability >= 35) return "Swing threat";
  if (isTopPlayer && playerForecast.winProbability >= 45)
    return "Steady favorite";
  if (playerForecast.winProbability >= 25) return "In the mix";
  if (playerForecast.winProbability >= 10) return "Needs a swing round";
  return "Chaos path";
}

function getSubtitle(roundsPlayed: number, forecast: RaceForecast): string {
  const confidence =
    forecast.confidence === "high"
      ? "high confidence"
      : forecast.confidence === "medium"
        ? "medium confidence"
        : "low confidence";
  const source = forecast.usesHistoricalData
    ? roundsPlayed > 0
      ? `${formatRoundCount(roundsPlayed)} tonight + history`
      : "player history"
    : `${formatRoundCount(roundsPlayed)} tonight`;
  return `Simulated from ${source} · ${confidence}`;
}

function getModelNote(forecast: RaceForecast): string {
  if (forecast.usesMechanicsModel) {
    return forecast.usesHistoricalData
      ? "models cards, blitz pile & player history"
      : "models cards, blitz pile & variance";
  }
  return forecast.usesHistoricalData
    ? "blends pace, variance & player history"
    : "accounts for pace & variance";
}

function formatRoundCount(roundsPlayed: number): string {
  return `${roundsPlayed} ${roundsPlayed === 1 ? "round" : "rounds"}`;
}

function getTopNextThreat(
  players: PlayerWithScore[],
  forecast: RaceForecast,
): { player: PlayerWithScore; pct: number } | null {
  let top: { player: PlayerWithScore; pct: number } | null = null;
  for (const player of players) {
    const pct = forecast.players[player.id]?.nextRoundWinProbability ?? 0;
    if (pct > (top?.pct ?? 0)) {
      top = { player, pct };
    }
  }
  return top && top.pct > 0 ? top : null;
}

function getTopBlitzThreat(
  players: PlayerWithScore[],
  forecast: RaceForecast,
): { player: PlayerWithScore; pct: number } | null {
  let top: { player: PlayerWithScore; pct: number } | null = null;
  for (const player of players) {
    const pct = forecast.players[player.id]?.nextRoundBlitzWinProbability ?? 0;
    if (pct > (top?.pct ?? 0)) {
      top = { player, pct };
    }
  }
  return top && top.pct > 0 ? top : null;
}

function getTopSwingThreat(
  players: PlayerWithScore[],
  forecast: RaceForecast,
): { player: PlayerWithScore; pct: number } | null {
  let top: { player: PlayerWithScore; pct: number } | null = null;
  for (const player of players) {
    const pct = forecast.players[player.id]?.nextRoundSwingProbability ?? 0;
    if (pct > (top?.pct ?? 0)) {
      top = { player, pct };
    }
  }
  return top && top.pct > 0 ? top : null;
}

function OutlookStat({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="min-w-0">
      <div className="truncate text-xs text-textMuted">{label}</div>
      <div className="figure mt-1 truncate text-xl text-brandAccent">
        {value}
      </div>
      {detail && (
        <div className="mt-0.5 truncate text-xs font-semibold text-textBody">
          {detail}
        </div>
      )}
    </div>
  );
}
