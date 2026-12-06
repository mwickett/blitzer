import { PlayerMark } from "./PlayerMark";
import { type PlayerWithScore } from "./types";

interface StandingsProps {
  players: PlayerWithScore[];
  winThreshold: number;
}

export function Standings({ players, winThreshold }: StandingsProps) {
  const sorted = [...players].sort((a, b) => b.score - a.score);

  // Compute ranks with ties (players at the same score share a rank)
  const ranks: number[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i === 0 || sorted[i].score !== sorted[i - 1].score) {
      ranks.push(i + 1);
    } else {
      ranks.push(ranks[i - 1]);
    }
  }

  return (
    <div className="px-4">
      <ol className="rounded-2xl border-[1.5px] border-[#e6d7c3] bg-white px-3.5">
        {sorted.map((player, i) => {
          const away = winThreshold - player.score;
          const progress = Math.max(
            0,
            Math.min(100, (player.score / winThreshold) * 100),
          );
          return (
            <li
              key={player.id}
              data-standing
              className="flex items-center gap-3 border-t border-[#efe3d0] py-3 first:border-t-0"
            >
              <span className="w-3.5 shrink-0 font-display text-base font-semibold text-[#8b5e3c]">
                {ranks[i]}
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
                <div
                  aria-hidden="true"
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#f1e6d4]"
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${progress}%`,
                      backgroundColor: player.color,
                    }}
                  />
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div
                  className={`font-display text-[28px] font-bold leading-none ${
                    player.score < 0 ? "text-[#b91c1c]" : "text-[#290806]"
                  }`}
                >
                  {player.score}
                </div>
                <div className="mt-0.5 text-xs text-[#8b5e3c]">{away} away</div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
