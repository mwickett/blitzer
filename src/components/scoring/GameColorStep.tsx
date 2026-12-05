// src/components/scoring/GameColorStep.tsx
"use client";

import { useRef, useState } from "react";
import { ColorPicker } from "./ColorPicker";
import { DeckPicker } from "./DeckPicker";
import type { DeckId } from "@/lib/scoring/decks";
import { useGameColors, type ColorStepPlayer } from "./useGameColors";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { PlayCircle, ArrowLeft } from "lucide-react";
import { ACCENT_COLORS } from "@/lib/scoring/colors";

interface GameColorStepProps {
  players: ColorStepPlayer[];
  onConfirm: (
    colors: Record<string, string>,
    decks: Record<string, DeckId | null>,
    saveCreatorDefault: boolean,
  ) => Promise<void>;
  onBack: () => void;
}

export function GameColorStep({ players, onConfirm, onBack }: GameColorStepProps) {
  const { colors, updateColor } = useGameColors(players);
  const [decks, setDecks] = useState<Record<string, DeckId | null>>(() =>
    Object.fromEntries(players.map((p) => [p.id, p.defaultDeck ?? null])),
  );
  const [saveAsDefault, setSaveAsDefault] = useState(true);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  const allowDuplicateColors = players.length > ACCENT_COLORS.length;

  const getInitials = (name: string) => name.substring(0, 2).toUpperCase();
  const handleConfirm = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setIsPending(true);
    setError(null);
    try {
      await onConfirm(colors, decks, saveAsDefault);
      // Creation succeeded. Stay disabled until navigation replaces this step.
    } catch (cause) {
      submitting.current = false;
      setIsPending(false);
      setError(cause instanceof Error ? cause.message : "Unable to create the game. Please try again.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="text-sm font-semibold text-[#5a341f] mb-1">
        Pick a color for each player
      </div>
      <p className="text-xs text-[#8b5e3c]">
        Playing with a particular deck? Tag it to see which one brings you luck.
      </p>

      <fieldset disabled={isPending} className="space-y-4">
        {players.map((player) => {
          const usedByOthers = Object.entries(colors)
            .filter(([id]) => id !== player.id)
            .map(([, c]) => c);

          return (
            <div
              key={player.id}
              className="bg-white border-[1.5px] border-[#e6d7c3] rounded-xl p-3"
            >
              <div className="flex items-center gap-2 mb-2">
                <Avatar className="h-7 w-7">
                  {player.avatarUrl ? (
                    <AvatarImage src={player.avatarUrl} alt={player.name} />
                  ) : (
                    <AvatarFallback className="bg-[#f0e6d2] text-[#2a0e02] text-xs">
                      {getInitials(player.name)}
                    </AvatarFallback>
                  )}
                </Avatar>
                <span className="text-sm font-semibold text-[#290806]">
                  {player.name}
                </span>
                {player.isCurrentUser && (
                  <span className="text-xs bg-[#f0e6d2] text-[#5a341f] px-2 py-0.5 rounded-full">
                    You
                  </span>
                )}
                {player.isGuest && (
                  <span className="text-xs bg-[#e6d7c3] text-[#5a341f] px-2 py-0.5 rounded-full">
                    Guest
                  </span>
                )}
              </div>

              <ColorPicker
                value={colors[player.id] ?? null}
                onChange={(color) => updateColor(player.id, color)}
                usedColors={usedByOthers}
                allowDuplicateColors={allowDuplicateColors}
              />

              <div className="mt-2">
                <DeckPicker
                  playerName={player.name}
                  value={decks[player.id] ?? null}
                  onChange={(deck) => setDecks((prev) => ({ ...prev, [player.id]: deck }))}
                />
              </div>

              {player.isCurrentUser && (
                <label className="flex items-center gap-2 mt-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveAsDefault}
                    onChange={(e) => setSaveAsDefault(e.target.checked)}
                    className="w-4 h-4 rounded border-[#e6d7c3] accent-[#290806]"
                  />
                  <span className="text-xs text-[#8b5e3c]">
                    Save as my default color and deck
                  </span>
                </label>
              )}

              {player.isGuest && (
                <p className="text-xs text-[#b8a08c] italic mt-2">
                  Color and deck saved to this game only
                </p>
              )}
            </div>
          );
        })}
      </fieldset>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <div className="flex justify-between items-center pt-2 border-t border-[#e6d7c3]">
        <Button type="button" variant="ghost" size="sm" className="text-[#5a341f]" onClick={onBack} disabled={isPending}>
          <ArrowLeft className="h-4 w-4 mr-1" />
          Back
        </Button>
        <Button
          className="bg-[#290806] hover:bg-[#3d1a0a] text-[#fff7ea] font-medium px-6"
          onClick={handleConfirm}
          disabled={isPending || players.length < 2}
        >
          <PlayCircle className="mr-2 h-4 w-4" />
          {isPending ? "Creating game…" : "Start Game"}
        </Button>
      </div>
    </div>
  );
}
