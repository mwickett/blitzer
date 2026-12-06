import { requireSignedIn } from "@/server/pageAuth";
import { redirect } from "next/navigation";
import Link from "next/link";
import CircleSetup from "./CircleSetup";

export default async function CircleSetupPage() {
  const { orgId } = await requireSignedIn();
  if (orgId) {
    redirect("/dashboard");
  }

  return (
    <div className="mx-auto w-full max-w-lg px-4 pt-8 pb-10">
      <p className="eyebrow">Circles</p>
      <h1 className="mt-1.5 font-display text-[32px] font-bold leading-[1.05] tracking-[-0.02em] text-brandAccent">
        Welcome to Circles
      </h1>
      <p className="mt-3 mb-6 text-[15px] leading-relaxed text-textBody">
        A Circle is the group you play Dutch Blitz with: your family, your game
        night crew, your coworkers. It keeps a regular table together, so you
        can start a game without sharing a code. For a one-off game, skip this
        and start a pickup game instead.
      </p>
      <CircleSetup />
      {!orgId && (
        <p className="mt-6 text-center text-sm text-textMuted">
          Just playing one game?{" "}
          <Link
            href="/games/new?type=pickup"
            className="font-semibold text-brandAccent underline decoration-borderWarm decoration-2 underline-offset-4"
          >
            Start a pickup game instead
          </Link>
        </p>
      )}
    </div>
  );
}
