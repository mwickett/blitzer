import { redirect } from "next/navigation";
import { currentRecapYear } from "@/lib/scoring/yearInBlitz";
import { requireSignedIn } from "@/server/pageAuth";

/** Opens the year worth showing: this one from December, else the last. */
export default async function YearIndex() {
  await requireSignedIn();
  redirect(`/year/${currentRecapYear(new Date())}`);
}
