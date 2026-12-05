"use client";

import { useState } from "react";

/**
 * A URL people need to paste somewhere else, with a button that copies it.
 * The text stays selectable for browsers without clipboard access.
 */
export function CopyableUrl({ url }: { url: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="mb-4 flex items-center gap-2 rounded-xl border-[1.5px] border-borderWarm bg-surfaceRaised p-2 pl-4">
      <code className="min-w-0 flex-1 truncate font-mono text-sm text-textBody select-all">
        {url}
      </code>
      <button
        type="button"
        onClick={copy}
        className="shrink-0 rounded-lg bg-brandAccent px-3 py-2 text-sm font-semibold text-brand press hover:bg-brandAccent/90"
      >
        {state === "copied" ? "Copied" : "Copy"}
      </button>
      <span role="status" className="sr-only">
        {state === "copied"
          ? "Address copied"
          : state === "failed"
            ? "Couldn't copy. Select the address and copy it yourself."
            : ""}
      </span>
    </div>
  );
}
