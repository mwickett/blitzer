import { after } from "next/server";
import type { PostHog } from "posthog-node";

/**
 * Previews and local servers share the production PostHog project; every
 * server event says where it came from so insights can filter to production.
 */
export function analyticsEnvironment() {
  return process.env.VERCEL_ENV ?? "development";
}

/** Delivery belongs to Next's background task, never the score transaction. */
export function captureServerEvent(
  client: Pick<PostHog, "captureImmediate">,
  event: Parameters<PostHog["captureImmediate"]>[0],
) {
  try {
    after(async () => {
      try {
        await client.captureImmediate({
          ...event,
          properties: { ...event.properties, environment: analyticsEnvironment() },
        });
      } catch {
        console.warn("Analytics delivery failed", { event: event.event });
      }
    });
  } catch {
    // No supported request lifetime (for example during offline tooling).
    // Analytics must not turn an already committed operation into a failure.
    console.warn("Analytics background task unavailable", { event: event.event });
  }
}
