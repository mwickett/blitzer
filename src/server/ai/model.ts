/**
 * OpenAI model shared by Insights chat, post-game stories and round recaps.
 * gpt-3.5-turbo was shut down on 2026-10-23; gpt-6-luna is OpenAI's listed
 * replacement for its small models.
 */
export const INSIGHTS_MODEL = "gpt-6-luna";

/**
 * gpt-6-luna reasons by default, and reasoning tokens count against the small
 * output caps these short texts use. None of them need reasoning.
 */
export const INSIGHTS_PROVIDER_OPTIONS = {
  openai: { reasoningEffort: "none" },
} as const;
