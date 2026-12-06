import {
  describeHighlight,
  type GameHighlight,
  type HighlightPlayer,
} from "@/lib/scoring/gameHighlights";
import {
  describeNamedMoment,
  type NamedMoment,
} from "@/lib/scoring/namedMoments";
import { MomentIcon } from "@/components/MomentIcon";

interface GameHighlightsProps {
  highlights: GameHighlight[];
  namedMoments?: NamedMoment[];
  players: (HighlightPlayer & { color: string })[];
}

export function GameHighlights({
  highlights,
  namedMoments = [],
  players,
}: GameHighlightsProps) {
  if (highlights.length === 0 && namedMoments.length === 0) return null;
  const byId = new Map(players.map((p) => [p.id, p]));
  const name = (id: string) => byId.get(id)?.name ?? "Someone";
  // Named moments lead: they are the game's turning points.
  const items = [
    ...namedMoments.map((moment) => ({
      key: moment.kind,
      ...describeNamedMoment(moment, name),
    })),
    ...highlights.map((highlight) => ({
      key: highlight.kind,
      ...describeHighlight(highlight, name),
    })),
  ];

  return (
    <section aria-labelledby="game-highlights" className="pt-6">
      <h3
        id="game-highlights"
        className="px-4 pb-2 font-display text-xl font-bold tracking-[-0.01em] text-brandAccent"
      >
        Highlights
      </h3>
      <ul className="mx-4 rounded-2xl border-[1.5px] border-borderWarm bg-white">
        {items.map(({ key, icon, title, detail }) => {
          return (
            <li
              key={key}
              className="flex items-center gap-3 border-t border-borderSoft px-3.5 py-3 first:border-t-0"
            >
              <MomentIcon icon={icon} />
              <div className="min-w-0">
                <div className="text-[15px] font-bold leading-tight text-brandAccent">
                  {title}
                </div>
                <div className="mt-0.5 text-[13px] leading-snug text-textMuted">
                  {detail}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
