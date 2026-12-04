import transformGameData, { type ScoredGame } from "@/lib/gameLogic";

/** What a shared game link says in a chat preview, before anyone opens it. */
export interface GameShareText {
  title: string;
  description: string;
}

const SCORED_WITH =
  "Scored with Blitzer, which does the Dutch Blitz math for your table.";

function rounds(count: number) {
  return `${count} ${count === 1 ? "round" : "rounds"}`;
}

/**
 * The preview names only what the public spectator page already shows: the
 * players' display names and their totals.
 */
export function describeGameForSharing(game: ScoredGame): GameShareText {
  const scores = transformGameData(game);
  const ranked = [...scores].sort((a, b) => b.total - a.total);
  const roundCount = game.rounds.length;

  const winner = scores.find((s) => s.isWinner);
  if (winner) {
    const runnerUp = ranked.find((s) => s.id !== winner.id);
    let title = `${winner.username} won at Dutch Blitz`;
    if (runnerUp?.total === winner.total) title += " on a tiebreak";
    else if (runnerUp) title += `, ${winner.total} to ${runnerUp.total}`;
    return {
      title,
      description: `Final scores and highlights from ${rounds(roundCount)}. ${SCORED_WITH}`,
    };
  }

  const [leader, second] = ranked;
  if (roundCount === 0 || !leader) {
    return {
      title: "A game of Dutch Blitz on Blitzer",
      description: `The standings fill in as each round is scored. ${SCORED_WITH}`,
    };
  }
  return {
    title:
      second?.total === leader.total
        ? `It's tied at Dutch Blitz after ${rounds(roundCount)}`
        : `${leader.username} leads at Dutch Blitz after ${rounds(roundCount)}`,
    description: `Live standings and every round so far. ${SCORED_WITH}`,
  };
}
