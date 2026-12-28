/**
 * The letters on each player's deck card, unique within one game so that two
 * players never share a card even when names start alike ("Mike", "Mary").
 *
 * Players whose initial is unique keep the single letter. Players who share
 * an initial get two letters: the initial plus their next word's initial
 * ("Mike W"), or their next letter not already used by an earlier player
 * ("Mi", "Ma"). A number is the last resort.
 */
export function playerMarkLabels(names: readonly string[]): string[] {
  const letters = names.map((name) => Array.from(name.trim()));
  const initials = letters.map((chars) => chars[0]?.toUpperCase() ?? "");
  const labels = [...initials];

  const groups = new Map<string, number[]>();
  initials.forEach((initial, index) => {
    groups.set(initial, [...(groups.get(initial) ?? []), index]);
  });

  for (const [initial, indexes] of groups) {
    // A blank name has no letter to tell apart; the caller picks its mark.
    if (!initial || indexes.length < 2) continue;
    const taken = new Set<string>();
    let n = 1;
    for (const index of indexes) {
      let pick = secondLetterOptions(names[index], letters[index]).find(
        (option) => !taken.has(option),
      );
      if (!pick) {
        while (taken.has(String(n))) n++;
        pick = String(n);
      }
      taken.add(pick);
      labels[index] = initial + pick;
    }
  }
  return labels;
}

/** Second-letter choices for one name: next word's initial, then later letters. */
function secondLetterOptions(name: string, chars: string[]): string[] {
  const options: string[] = [];
  const words = name.trim().split(/\s+/);
  const nextWord = words[1] ? Array.from(words[1])[0] : undefined;
  if (nextWord && /\p{L}/u.test(nextWord)) options.push(nextWord.toUpperCase());
  for (const char of chars.slice(1)) {
    if (!/\p{L}/u.test(char)) continue;
    const lower = char.toLowerCase();
    if (!options.includes(lower)) options.push(lower);
  }
  return options;
}
