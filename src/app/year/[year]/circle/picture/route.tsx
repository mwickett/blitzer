import { ImageResponse } from "next/og";
import { auth } from "@clerk/nextjs/server";
import { isYearOver, parseRecapYear } from "@/lib/scoring/yearInBlitz";
import { getMyCircleYear } from "@/server/queries/yearInBlitz";
import {
  CircleYearPicture,
  EmptyYearPicture,
  PICTURE_SIZE,
} from "../../../pictures";

export const dynamic = "force-dynamic";

/** The active Circle's year as a picture, for "Share the Circle's year". */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ year: string }> },
) {
  const { userId, orgId } = await auth();
  if (!userId) return new Response("Unauthorized", { status: 401 });
  const now = new Date();
  const year = parseRecapYear((await params).year, now);
  if (year === null || !orgId) {
    return new Response("Not found", { status: 404 });
  }

  const { circleName, ...summary } = await getMyCircleYear(year);
  return new ImageResponse(
    summary.games ? (
      <CircleYearPicture
        year={summary}
        circleName={circleName}
        final={isYearOver(year, now)}
      />
    ) : (
      <EmptyYearPicture year={year} />
    ),
    { ...PICTURE_SIZE, headers: { "Cache-Control": "private, no-store" } },
  );
}
