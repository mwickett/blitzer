import { type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The bar that keeps a screen's main action under the thumb. It sticks to
 * the bottom of its section and clears the home indicator.
 */
export function StickyAction({
  children,
  notice,
  className,
}: {
  children: ReactNode;
  /** An error or a status line, shown above the buttons. */
  notice?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-40 mt-6 border-t border-borderWarm bg-brand/95 px-4 pt-3 pb-safe backdrop-blur-sm print:hidden",
        className,
      )}
    >
      <div className="mx-auto max-w-[560px]">
        {notice}
        <div className="flex gap-2">{children}</div>
      </div>
    </div>
  );
}
