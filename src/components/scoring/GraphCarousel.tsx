"use client";

import { useRef, useState, useEffect, type ReactNode } from "react";
import { usePostHog } from "posthog-js/react";

interface GraphCarouselProps {
  children: ReactNode[];
  /** Analytics names for each card, in order (e.g. "hot_cold"). */
  graphNames?: string[];
  /** What each card is called on its tab, in order (e.g. "Hot and cold"). */
  labels?: string[];
  /** Where the carousel is shown, for analytics. */
  context?: "between_rounds" | "game_over";
}

export function GraphCarousel({
  children,
  graphNames,
  labels,
  context,
}: GraphCarouselProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const posthog = usePostHog();
  // Count each card once per mount; the first card is visible by default.
  const viewed = useRef(new Set<number>([0]));
  const namesKey = graphNames?.join(",") ?? "";

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const names = namesKey ? namesKey.split(",") : [];
    const track = (index: number) => {
      if (viewed.current.has(index)) return;
      viewed.current.add(index);
      try {
        posthog?.capture("scoring_graph_viewed", {
          graph: names[index] ?? `card_${index}`,
          position: index,
          context,
        });
      } catch {
        // Optional analytics must not affect the carousel.
      }
    };

    const handleScroll = () => {
      const scrollLeft = el.scrollLeft;
      const firstCard = el.firstElementChild as HTMLElement | null;
      if (!firstCard) return;
      const cardStride = firstCard.offsetWidth + 12; // card width + gap-3
      // Elastic overscroll (Safari) can report a negative scrollLeft.
      const index = Math.max(
        0,
        Math.min(Math.round(scrollLeft / cardStride), children.length - 1),
      );
      setActiveIndex(index);
      track(index);
    };

    el.addEventListener("scroll", handleScroll, { passive: true });
    return () => el.removeEventListener("scroll", handleScroll);
  }, [children.length, namesKey, context, posthog]);

  const jumpTo = (index: number) => {
    const el = scrollRef.current;
    const firstCard = el?.firstElementChild as HTMLElement | null;
    if (!el || !firstCard) return;
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The scroll handler follows with the active tab and the analytics.
    el.scrollTo?.({
      left: index * (firstCard.offsetWidth + 12),
      behavior: reduced ? "auto" : "smooth",
    });
  };

  return (
    <div className="pt-2">
      {/* Named tabs: what the other cards are, and one tap to reach them */}
      {labels && children.length > 1 && (
        <div
          role="group"
          aria-label="Charts"
          className="scrollbar-hide relative flex gap-1.5 overflow-x-auto px-4 pb-2.5"
          style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
        >
          {children.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-current={i === activeIndex ? "true" : undefined}
              onClick={() => jumpTo(i)}
              className={`press h-9 shrink-0 rounded-full px-3.5 text-[13px] font-bold ${
                i === activeIndex
                  ? "bg-brandAccent text-brand"
                  : "border-[1.5px] border-borderWarm bg-white text-textBody"
              }`}
            >
              {labels[i] ?? `Chart ${i + 1}`}
            </button>
          ))}
        </div>
      )}

      <div
        ref={scrollRef}
        className="scrollbar-hide relative flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 pb-1"
        style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
      >
        {children.map((child, i) => (
          // Positioned, so a card's screen-reader text is clipped with it
          // instead of widening the page.
          <div
            key={i}
            className="relative flex min-w-[86%] snap-start *:w-full md:min-w-[60%]"
          >
            {child}
          </div>
        ))}
        {/* Peek spacer */}
        <div className="min-w-[2%] shrink-0" />
      </div>

      {/* Dot indicators, when the cards carry no names */}
      {!labels && children.length > 1 && (
        <div className="mt-2 flex justify-center gap-1.5">
          {children.map((_, i) => (
            <div
              key={i}
              className={`h-1.5 w-1.5 rounded-full transition-colors ${
                i === activeIndex ? "bg-[#290806]" : "bg-[#d1bfa8]"
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
