import type { WebhookEvent, UserJSON } from "@clerk/nextjs/server";
import { verifyWebhook } from "@clerk/nextjs/webhooks";
import { type NextRequest } from "next/server";
import PostHogClient from "@/app/posthog";
import { sendWelcomeEmail } from "@/server/email";
import { stableEventId } from "@/server/eventIds";
import { captureServerEvent } from "@/server/telemetry";
import {
  AccountEmailConflictError,
  resolveClerkUser,
} from "@/server/users/provision";
import { deactivateUser } from "@/server/users/deactivate";

export async function POST(req: NextRequest) {
  let evt: WebhookEvent;
  try {
    evt = (await verifyWebhook(req)) as WebhookEvent;
  } catch {
    console.error("Clerk webhook verification failed");
    return new Response("Webhook verification failed", { status: 400 });
  }

  if (evt.type === "user.created" || evt.type === "user.updated") {
    try {
      const profile = evt.data;
      const user = await resolveClerkUser(
        profile.id,
        () => ({
          email: getPrimaryEmail(profile),
          username: profile.username,
          avatarUrl: profile.image_url,
        }),
        evt.type === "user.updated" ? "sync" : "provision",
      );

      if (evt.type === "user.created") {
        // The pickup join may already have provisioned the row. Welcome that
        // player too, with a stable identity key for provider retry deduplication.
        const result = await sendWelcomeEmail({
          email: user.email,
          username: user.username,
          userId: user.id,
        });
        if (!result.success) {
          console.error("Welcome email failed", { userId: user.id });
        }
        // Counted here so every new account counts once, however it signed
        // up. Where it came from is the marketing_cta_clicked before it. A
        // redelivered event repeats this id and time, so PostHog keeps one.
        captureServerEvent(PostHogClient(), {
          distinctId: profile.id,
          event: "user_signed_up",
          uuid: stableEventId(`user_signed_up:${profile.id}`),
          ...(profile.created_at
            ? { timestamp: new Date(profile.created_at) }
            : {}),
        });
      }
    } catch (error) {
      if (error instanceof AccountEmailConflictError) {
        console.error("Clerk account email conflict", { userId: evt.data.id });
        return new Response("Account email conflict", { status: 409 });
      }
      console.error("Failed to synchronize Clerk user", {
        userId: evt.data.id,
        eventType: evt.type,
      });
      return new Response("Failed to synchronize user", { status: 500 });
    }
  }

  // Deleting the Clerk account (in Blitzer or from Clerk's own profile page)
  // deactivates the local row rather than removing it, so other players' game
  // history stays intact. A recreated Clerk account is a distinct identity.
  if (evt.type === "user.deleted" && evt.data.id) {
    try {
      await deactivateUser(evt.data.id, { anonymize: false });
    } catch {
      console.error("Failed to deactivate deleted Clerk user", {
        userId: evt.data.id,
      });
      return new Response("Failed to deactivate user", { status: 500 });
    }
  }

  return new Response("", { status: 200 });
}

// Return user's primary email
function getPrimaryEmail(user: UserJSON) {
  const primaryEmailId = user.primary_email_address_id;

  if (
    !primaryEmailId ||
    !user.email_addresses ||
    user.email_addresses.length === 0
  ) {
    throw new Error("No primary email found for user");
  }

  const primaryEmailObject = user.email_addresses.find(
    (email) => email.id === primaryEmailId
  );

  if (!primaryEmailObject) {
    throw new Error("Primary email not found in email addresses");
  }

  return primaryEmailObject.email_address;
}
