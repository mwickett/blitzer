"use client";

import { Printer } from "lucide-react";
import { usePostHog } from "posthog-js/react";

export type Printable = "score_sheet" | "box_cards";

/**
 * Prints one printable on its own. The page holds both; while printing, the
 * body names the one to keep (see the print rules in globals.css), and the
 * name is cleared once the print dialog closes.
 */
export function PrintButton({
  printable,
  children,
}: {
  printable: Printable;
  children: React.ReactNode;
}) {
  const posthog = usePostHog();

  const print = () => {
    const { body } = document;
    body.dataset.printing = printable;
    const done = () => {
      delete body.dataset.printing;
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    try {
      posthog?.capture("printable_print_clicked", { printable });
    } catch {
      // Optional analytics must not stop the print.
    }
    window.print();
  };

  return (
    <button
      type="button"
      onClick={print}
      className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border-[1.5px] border-brandAccent bg-brandAccent px-5 py-3 text-[15px] font-semibold text-brand press hover:bg-brandAccent/90"
    >
      <Printer className="h-4 w-4" aria-hidden />
      {children}
    </button>
  );
}
