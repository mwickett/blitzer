"use client";

import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
import { ACCENT_COLORS } from "@/lib/scoring/colors";

interface CelebrationOverlayProps {
  winnerName: string;
  winnerScore: number;
  winnerColor: string;
  onComplete: () => void;
}

function generateConfetti(count: number, colors: string[]) {
  return Array.from({ length: count }, (_, i) => ({
    id: i,
    color: colors[i % colors.length],
    left: `${Math.random() * 100}%`,
    top: `${-10 + Math.random() * 20}%`,
    size: 4 + Math.random() * 8,
    isCircle: Math.random() > 0.5,
    delay: `${Math.random() * 0.5}s`,
    duration: `${2 + Math.random() * 1.5}s`,
  }));
}

const CONFETTI_COLORS = [
  ...ACCENT_COLORS.map((c) => c.value),
  "#fff",
  "#fbbf24",
];

export function CelebrationOverlay({
  winnerName,
  winnerScore,
  winnerColor,
  onComplete,
}: CelebrationOverlayProps) {
  const [visible, setVisible] = useState(true);
  const [confetti] = useState(() => generateConfetti(50, CONFETTI_COLORS));

  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(false);
      onComplete();
    }, 2500);
    return () => clearTimeout(timer);
  }, [onComplete]);

  if (!visible) return null;

  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center pointer-events-none animate-[celebrationFade_2.5s_ease-out_forwards]">
      {/* Background flash */}
      <div
        className="absolute inset-0 animate-[bgFlash_2.5s_ease-out_forwards]"
        style={{ backgroundColor: winnerColor }}
      />

      {/* Confetti */}
      <div className="absolute inset-0 overflow-hidden motion-reduce:hidden">
        {confetti.map((c) => (
          <div
            key={c.id}
            className="absolute animate-[confettiFall_3s_ease-out_forwards]"
            style={{
              left: c.left,
              top: c.top,
              width: c.size,
              height: c.size,
              backgroundColor: c.color,
              borderRadius: c.isCircle ? "50%" : "2px",
              animationDelay: c.delay,
              animationDuration: c.duration,
              opacity: 0,
            }}
          />
        ))}
      </div>

      {/* Content */}
      <div className="relative z-10 text-center animate-[contentPop_2.5s_ease-out_forwards] motion-reduce:animate-none">
        <div className="mb-3 flex justify-center animate-[trophyBounce_2.5s_ease-out_forwards] motion-reduce:animate-none">
          <Trophy aria-hidden className="h-16 w-16 text-white" strokeWidth={1.75} />
        </div>
        <div className="font-display text-4xl font-bold text-white celebration-shadow">
          {winnerName}
        </div>
        <div className="text-base font-semibold text-white/85">
          wins the game!
        </div>
        <div className="figure mt-2 text-6xl text-white celebration-shadow">
          {winnerScore}
        </div>
      </div>
    </div>
  );
}
