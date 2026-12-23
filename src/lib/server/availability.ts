import "server-only";
import { dubaiDay, type BookingStatus } from "@/lib/booking";
import { stateOf, type Availability, type Trip } from "@/lib/availability";
import { db } from "./db";

// Where the website reads whether a yacht can go out today. Two things decide it, and the crew's own word comes first:
// a boat they have taken off the water (Boat.status in the admin panel) is not offered at all, and otherwise the
// bookings of today say whether she is out now, free, or taken for the rest of the day.
//
// This is never kept: a booking made a moment ago must show at once, which is the whole point of saying it.

const LIVE: BookingStatus[] = ["NEW", "CONFIRMED", "DONE"];

/** The time of day in Dubai as minutes since midnight */
export function dubaiMinutes(at = new Date()) {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit", hour12: false })
    .format(at)
    .split(":")
    .map(Number);
  return (h % 24) * 60 + m;
}

/**
 * How every yacht stands today, by the address of its service. A service nobody has booked today is not in the
 * answer at all and is free; one whose boats the crew have all taken off the water is "off".
 */
export async function availabilityToday(): Promise<{ day: string; now: string; yachts: Record<string, Availability> }> {
  const day = dubaiDay(new Date());
  const now = dubaiMinutes();
  const yachts: Record<string, Availability> = {};
  try {
    const [trips, services] = await Promise.all([
      db.booking.findMany({
        where: { date: new Date(`${day}T00:00:00Z`), status: { in: LIVE } },
        select: { serviceSlug: true, time: true, hours: true, status: true },
      }),
      // a service with boats of its own is only offered while at least one of them is available to the crew
      db.service.findMany({ where: { boats: { some: {} } }, select: { slug: true, boats: { select: { status: true } } } }),
    ]);
    const byYacht = new Map<string, Trip[]>();
    // NEW is a booking the crew has not answered yet: it holds the hours without taking them
    for (const t of trips)
      byYacht.set(t.serviceSlug, [...(byYacht.get(t.serviceSlug) ?? []), { time: t.time, hours: t.hours, confirmed: t.status !== "NEW" }]);
    for (const [slug, theirs] of byYacht) yachts[slug] = stateOf(theirs, now);
    // the crew's own word on the boats comes first, and it is said in their words: a yacht they have marked booked
    // reads as booked, one in for repair reads as that, and the rest are simply not on offer
    for (const s of services) {
      if (s.boats.some((b) => b.status === "AVAILABLE")) continue;
      const how = s.boats.some((b) => b.status === "BOOKED") ? "full" : s.boats.some((b) => b.status === "MAINTENANCE") ? "fixing" : "off";
      yachts[s.slug] = { state: how };
    }
  } catch {
    // without a database nothing is claimed: every yacht is shown as it was, with no word either way
  }
  return { day, now: `${String(Math.floor(now / 60)).padStart(2, "0")}:${String(now % 60).padStart(2, "0")}`, yachts };
}
