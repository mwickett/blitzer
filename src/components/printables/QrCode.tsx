import { cn } from "@/lib/utils";

/** A code drawn by qrSvg, sized by its box. */
export function QrCode({ svg, className }: { svg: string; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("shrink-0 [&>svg]:block [&>svg]:h-full [&>svg]:w-full", className)}
      // Markup from the qrcode library for a fixed address of ours.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
