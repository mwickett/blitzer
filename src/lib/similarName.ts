/**
 * Lowercase letters and digits, with accents dropped from Latin letters only:
 * "José W." → "josew". Elsewhere a mark is part of the spelling ("げ" is not
 * "け", and Hindi vowels are marks), so those stay.
 */
function normalize(name: string) {
  return name
    .normalize("NFKD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N}]/gu, "")
    .toLowerCase();
}

const lengthOf = (text: string) => Array.from(text).length;

/** One letter says nothing, unless it is a whole name such as "明" or "진". */
const isName = (text: string) =>
  lengthOf(text) >= 2 || /^[\p{Script=Han}\uAC00-\uD7A3]$/u.test(text);

/**
 * True when a guest's name looks like the host typed themselves in: the name
 * is one of the host's names, the start of one ("Sam" for "samk88"), or
 * begins with one as its first word ("Sam K" for "sam"). Two letters start
 * too many names ("Bo", "Bob") to count as the start of one. It only drives a
 * hint, so a false match costs a line of text.
 */
export function looksLikeHost(
  guestName: string,
  hostNames: readonly (string | null | undefined)[],
) {
  const guest = normalize(guestName);
  if (!isName(guest)) return false;
  const firstWord = normalize(guestName.trim().split(/\s+/)[0]);
  return hostNames.some((hostName) => {
    const host = normalize(hostName ?? "");
    if (!isName(host)) return false;
    return (
      host === guest ||
      host === firstWord ||
      (lengthOf(guest) >= 3 && host.startsWith(guest))
    );
  });
}
