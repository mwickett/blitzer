import { ImageResponse } from "next/og";
import { auth } from "@clerk/nextjs/server";
import { isYearOver, parseRecapYear } from "@/lib/scoring/yearInBlitz";
import { getMyYear } from "@/server/queries/yearInBlitz";
import {
  EmptyYearPicture,
  PICTURE_SIZE,
  PlayerYearPicture,
} from "../../pictures";

export const dynamic = "force-dynamic";

/** The signed-in player's year as a picture, for "Share your year". */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ year: string }> },
) {
  const { userId } = await auth();
  if (!userId) return new Response("Unauthorized", { status: 401 });
  const now = new Date();
  const year = parseRecapYear((await params).year, now);
  if (year === null) return new Response("Not found", { status: 404 });

  const summary = await getMyYear(year);
  return new ImageResponse(
    summary.games ? (
      <PlayerYearPicture year={summary} final={isYearOver(year, now)} />
    ) : (
      <EmptyYearPicture year={year} />
    ),
    { ...PICTURE_SIZE, headers: { "Cache-Control": "private, no-store" } },
  );
}
