import { getKeyMomentsForGame } from "@/server/queries/keyMoments";
import { Camera } from "lucide-react";
import { KeyMomentDeleteButton, KeyMomentUpload } from "./KeyMomentUpload";

/** Captioned photos from the table, under the scoreboard. */
export default async function KeyMoments({
  gameId,
  viewerId,
  canUpload,
  rounds,
}: {
  gameId: string;
  viewerId: string | null;
  canUpload: boolean;
  rounds: { id: string; round: number }[];
}) {
  const photos = await getKeyMomentsForGame(gameId, viewerId);
  if (!photos.length && !canUpload) return null;

  return (
    <section aria-labelledby="key-moments-heading" className="px-4 pt-1.5 pb-3">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 id="key-moments-heading" className="eyebrow flex items-center gap-2">
          <Camera aria-hidden="true" className="h-4 w-4" />
          Key moments
        </h2>
        {canUpload ? (
          <KeyMomentUpload gameId={gameId} rounds={rounds} photoCount={photos.length} />
        ) : null}
      </div>
      {photos.length ? (
        <ul className="grid grid-cols-1 gap-3 pt-1 pb-2 sm:grid-cols-2">
          {photos.map((photo) => (
            <li
              key={photo.id}
              className="overflow-hidden rounded-xl border-[1.5px] border-borderSoft bg-white"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- resized before upload; served from Blob */}
              <img
                src={photo.url}
                alt={photo.caption ?? "A key moment from this game"}
                loading="lazy"
                className="aspect-4/3 w-full object-cover"
              />
              <div className="space-y-1 px-3 py-2 text-sm">
                {photo.caption ? (
                  <p className="font-semibold text-brandAccent">{photo.caption}</p>
                ) : null}
                <div className="flex items-center justify-between gap-2 text-xs text-textMuted">
                  <span>
                    {photo.roundNumber ? `Round ${photo.roundNumber}` : "This game"}
                    {photo.uploaderName ? ` · ${photo.uploaderName}` : ""}
                  </span>
                  {photo.canDelete ? (
                    <KeyMomentDeleteButton gameId={gameId} photoId={photo.id} />
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pb-1 text-sm text-textMuted">
          Snap the big Blitz, the table, or the sore loser. Photos show here for everyone who opens this game.
        </p>
      )}
    </section>
  );
}
