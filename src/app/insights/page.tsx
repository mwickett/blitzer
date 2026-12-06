import type { Metadata } from "next";
import ModernChatUI from "./ModernChatUI";
import { isLlmFeaturesEnabled } from "@/featureFlags";
import PlayerHighlights from "@/components/insights/PlayerHighlights";
import { getPlayerHighlightsForClerkUser } from "@/server/queries/playerHighlights";
import { getStoryPromptForClerkUser } from "@/server/queries/storyPrompt";
import { StoryPromptForm } from "@/components/insights/StoryPromptForm";
import { requireCircle } from "@/server/pageAuth";

export const metadata: Metadata = { title: "Insights — Blitzer" };

export default async function InsightsPage() {
  const { userId } = await requireCircle();

  // Check if LLM features are enabled
  const llmFeaturesEnabled = await isLlmFeaturesEnabled();
  const [highlights, storyPrompt] = llmFeaturesEnabled
    ? await Promise.all([getPlayerHighlightsForClerkUser(userId), getStoryPromptForClerkUser(userId)])
    : [null, null];

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-4 md:pt-8">
      <p className="eyebrow">Experimental</p>
      <h1 className="mt-2 mb-5 font-display text-[30px] font-bold leading-none tracking-[-0.02em] text-brandAccent">
        Game Insights
      </h1>

      {highlights ? (
        <div className="space-y-8">
          <PlayerHighlights highlights={highlights} />
          <section aria-labelledby="chat-heading" className="space-y-3">
            <h2 id="chat-heading" className="font-display text-xl font-bold tracking-[-0.01em] text-brandAccent">Ask about your games</h2>
            <p className="text-sm leading-snug text-textMuted">
              Chat about your record, your rivals, and your most memorable games.
            </p>
            <ModernChatUI />
          </section>
          <StoryPromptForm initialPrompt={storyPrompt} />
        </div>
      ) : (
        <div className="rounded-2xl border-[1.5px] border-dashed border-borderWarm p-6 text-center">
          <h2 className="mb-2 font-display text-xl font-bold text-brandAccent">Coming Soon</h2>
          <p className="text-sm text-textMuted">
            AI-powered insights about your games are coming soon! Check back
            later for personalized analysis of your gameplay.
          </p>
        </div>
      )}
    </div>
  );
}
