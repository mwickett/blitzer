"use client";

import { useState, useEffect, useRef } from "react";
import {
  useOrganizationList,
  useOrganization,
  CreateOrganization,
} from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

export default function CircleSetup() {
  const router = useRouter();
  const { organization, isLoaded: organizationLoaded } = useOrganization();
  const { isLoaded, userInvitations, userMemberships, setActive } = useOrganizationList({
    userInvitations: { status: "pending", infinite: true },
    userMemberships: { infinite: true },
  });
  const [step, setStep] = useState<"invitations" | "create">("invitations");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joinedCircle, setJoinedCircle] = useState<{ id: string; name: string } | null>(null);
  const pending = useRef(false);

  // When org becomes active after accepting an invitation,
  // redirect to dashboard. Circle creation uses Clerk's
  // afterCreateOrganizationUrl to redirect to /dashboard
  // directly, which survives component remounts.
  // Note: only redirect, don't setState — avoids cascading renders.
  useEffect(() => {
    if (organization && step !== "create" && !pending.current) {
      router.replace("/dashboard");
    }
  }, [organization, step, router]);

  if (!isLoaded || !organizationLoaded || userInvitations.isLoading || userMemberships.isLoading) {
    return (
      <div role="status" aria-label="Loading circles" className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-textMuted" />
      </div>
    );
  }

  if (organization && step !== "create") {
    return (
      <p role="status" className="text-sm text-textMuted">
        Opening your Circle…
      </p>
    );
  }

  const pendingInvitations = (userInvitations?.data ?? []).filter(
    (invitation) => invitation.publicOrganizationData.id !== joinedCircle?.id,
  );
  const memberships = userMemberships?.data ?? [];

  const openCircle = async (organizationId: string, invitationId?: string) => {
    if (pending.current || !setActive) return;
    pending.current = true;
    setPendingId(invitationId ?? organizationId);
    setError(null);
    try {
      if (invitationId) {
        const invitation = pendingInvitations.find((inv) => inv.id === invitationId);
        if (!invitation) throw new Error("Invitation unavailable");
        await invitation.accept();
        setJoinedCircle({ id: organizationId, name: invitation.publicOrganizationData.name });
      }
      await setActive({ organization: organizationId });
      router.replace("/dashboard");
      router.refresh();
      // Keep actions disabled until navigation completes.
    } catch {
      pending.current = false;
      setPendingId(null);
      setError("Unable to open this Circle. Please try again.");
    }
  };

  const row =
    "flex items-center justify-between gap-3 border-t border-borderSoft px-4 py-3 first:border-t-0";
  const list =
    "overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white";

  return (
    <div className="space-y-6">
      {joinedCircle && pendingId !== null && (
        <p role="status" className="text-sm text-textMuted">
          Opening {joinedCircle.name}…
        </p>
      )}
      {error && (
        <div className="space-y-2">
          <p role="alert" className="text-sm font-semibold text-loss">
            {error}
          </p>
          {joinedCircle && (
            <Button
              disabled={pendingId !== null}
              onClick={() => openCircle(joinedCircle.id)}
            >
              Open {joinedCircle.name}
            </Button>
          )}
        </div>
      )}
      {(userInvitations.error || userMemberships.error) && (
        <div role="alert" className="space-y-2 text-sm font-semibold text-loss">
          <p>Unable to load your Circles. Please try again.</p>
          <Button
            variant="outline"
            onClick={() => {
              void userInvitations.revalidate?.();
              void userMemberships.revalidate?.();
            }}
          >
            Try again
          </Button>
        </div>
      )}
      {step === "invitations" && (
        <>
          {memberships.length > 0 && (
            <section>
              <h2 className="eyebrow mb-2">Your Circles</h2>
              <div className={list}>
                {memberships.map(({ organization: circle }) => (
                  <div key={circle.id} className={row}>
                    <span className="min-w-0 truncate font-semibold text-brandAccent">
                      {circle.name}
                    </span>
                    <Button
                      size="sm"
                      disabled={pendingId !== null}
                      onClick={() => openCircle(circle.id)}
                    >
                      {pendingId === circle.id ? "Opening…" : "Open"}
                    </Button>
                  </div>
                ))}
              </div>
              {userMemberships.hasNextPage && (
                <Button
                  variant="outline"
                  className="mt-3"
                  disabled={userMemberships.isFetching || pendingId !== null}
                  onClick={() => userMemberships.fetchNext?.()}
                >
                  More Circles
                </Button>
              )}
            </section>
          )}

          <section>
            <h2 className="eyebrow mb-2">Invitations</h2>
            {pendingInvitations.length === 0 ? (
              <p className="rounded-2xl border-[1.5px] border-dashed border-borderWarm px-4 py-4 text-sm text-textMuted">
                No pending invitations. Create your own Circle below.
              </p>
            ) : (
              <div className={list}>
                {pendingInvitations.map((invitation) => (
                  <div key={invitation.id} className={row}>
                    <span className="min-w-0 truncate font-semibold text-brandAccent">
                      {invitation.publicOrganizationData?.name ?? "A circle"}
                    </span>
                    <Button
                      size="sm"
                      disabled={pendingId !== null}
                      onClick={() =>
                        openCircle(
                          invitation.publicOrganizationData.id,
                          invitation.id,
                        )
                      }
                    >
                      {pendingId === invitation.id ? "Joining…" : "Join"}
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {userInvitations.hasNextPage && (
              <Button
                variant="outline"
                className="mt-3"
                disabled={userInvitations.isFetching || pendingId !== null}
                onClick={() => userInvitations.fetchNext?.()}
              >
                More invitations
              </Button>
            )}
          </section>

          <Button
            className="h-[52px] w-full text-base"
            variant={
              pendingInvitations.length || memberships.length
                ? "outline"
                : "default"
            }
            disabled={pendingId !== null}
            onClick={() => setStep("create")}
          >
            Create a new circle instead
          </Button>
        </>
      )}

      {step === "create" && (
        <section>
          <h2 className="eyebrow mb-2">Create your Circle</h2>
          <CreateOrganization afterCreateOrganizationUrl="/dashboard" />
        </section>
      )}
    </div>
  );
}
