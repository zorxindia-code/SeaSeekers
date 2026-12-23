import { connection } from "next/server";
import { openRoute } from "@/lib/server/api";
import { availabilityToday } from "@/lib/server/availability";

/**
 * Which yachts can go out today, for the pages and the chat. Asked from the browser rather than written into the
 * pages, so the pages stay prerendered and the answer is the one of this minute: a booking made a moment ago shows
 * on the next page that asks.
 */
export const GET = openRoute(async () => {
  await connection();
  return availabilityToday();
});
