import { createHash } from "node:crypto";

/**
 * A UUID that is the same every time for the same key. Sent as an event's
 * `uuid` with a fixed timestamp, it lets PostHog drop a retried duplicate.
 * Shaped as an RFC 4122 name-based UUID (version 5, variant 10xx).
 */
export function stableEventId(key: string) {
  const hex = createHash("sha256").update(key).digest("hex");
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}
