/** Lowercase letters and digits only, with accents dropped: "José W." → "josew". */
function normalize(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();
}

/**
 * True when a guest's name looks like the host typed themselves in: the name
 * is one of the host's names, the start of one ("Sam" for "samk88"), or
 * begins with one as its first word ("Sam K" for "sam"). It only drives a
 * hint, so a false match costs a line of text.
 */
export function looksLikeHost(
  guestName: string,
  hostNames: readonly (string | null | undefined)[],
) {
  const guest = normalize(guestName);
  if (Array.from(guest).length < 2) return false;
  const firstWord = normalize(guestName.trim().split(/\s+/)[0]);
  return hostNames.some((hostName) => {
    const host = normalize(hostName ?? "");
    if (Array.from(host).length < 2) return false;
    return host.startsWith(guest) || host === firstWord;
  });
}
