import "server-only";
import { dubaiDay, HOLDING } from "@/lib/booking";
import { minutesOf, stateOf, type Availability, type Trip } from "@/lib/availability";
import { db } from "./db";

// Where the website reads whether a yacht can go out today. Two things decide it, and the crew's own word comes first:
// a boat they have taken off the water (Boat.status in the admin panel) is not offered at all, and otherwise the
// bookings of today say whether she is out now, free, or taken for the rest of the day.
//
// This is never kept: a booking made a moment ago must show at once, which is the whole point of saying it.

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
    const today = new Date(`${day}T00:00:00Z`);
    const [trips, services, ahead, overnight] = await Promise.all([
      db.booking.findMany({
        where: { date: new Date(`${day}T00:00:00Z`), status: { in: HOLDING } },
        select: { serviceSlug: true, time: true, hours: true, status: true },
      }),
      // a service with boats of its own is only offered while at least one of them is available to the crew
      db.service.findMany({ where: { boats: { some: {} } }, select: { slug: true, boats: { select: { status: true } } } }),
      // the days ahead that are already spoken for: a yacht free today may still be out on the day somebody wants
      db.booking.findMany({
        where: { date: { gt: new Date(`${day}T00:00:00Z`) }, status: { in: HOLDING } },
        select: { serviceSlug: true, date: true },
        orderBy: { date: "asc" },
      }),
      // yesterday's: one that ran past midnight still has her this morning
      db.booking.findMany({
        where: { date: new Date(today.getTime() - 24 * 60 * 60 * 1000), status: { in: HOLDING } },
        select: { serviceSlug: true, time: true, hours: true, status: true },
      }),
    ]);
    for (const t of overnight) {
      const left = minutesOf(t.time) + t.hours * 60 - 24 * 60;
      if (left > now) trips.push({ ...t, time: "00:00", hours: left / 60 }); // what is left of it, as a trip of today
    }
    const soonest = new Map<string, string>();
    for (const t of ahead) if (!soonest.has(t.serviceSlug)) soonest.set(t.serviceSlug, t.date.toISOString().slice(0, 10));
    const byYacht = new Map<string, Trip[]>();
    // NEW is a booking the crew has not answered yet: it holds the hours without taking them
    for (const t of trips)
      byYacht.set(t.serviceSlug, [...(byYacht.get(t.serviceSlug) ?? []), { time: t.time, hours: t.hours, confirmed: t.status !== "NEW" }]);
    for (const [slug, theirs] of byYacht) yachts[slug] = stateOf(theirs, now);
    // nothing of today is hers, but a day ahead is: the website says which, so it tells the crew's own story
    for (const [slug, on] of soonest) {
      const how = yachts[slug] ?? { state: "free" as const };
      if (how.state === "free" && !how.from) yachts[slug] = { ...how, next: on };
    }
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
