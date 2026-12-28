import "server-only";
import { HOLDING, overlaps } from "@/lib/booking";
import { db } from "./db";

// One yacht, one trip at a time. Every place that puts a trip on the water (a new booking, a change the crew approve, a
// cancelled booking taken up again) asks here, so they all mean the same thing by "already out".

/** The database, or a transaction of it: the bookings are all that is needed */
type Tx = Pick<typeof db, "booking">;
const DAY = 24 * 60 * 60 * 1000;

export type TripTime = { serviceSlug: string; date: Date; time: string; hours: number };

/**
 * Is the yacht out at any of those hours? The day before and the day after are read too: a trip may run past midnight,
 * and the longest is 24 hours, so no other day can reach it. `except`: the booking being moved, which is not in its own way.
 */
export async function isTaken(trip: TripTime, except?: string, client: Tx = db): Promise<boolean> {
  const at = trip.date.getTime();
  const near = await client.booking.findMany({
    where: {
      serviceSlug: trip.serviceSlug,
      date: { gte: new Date(at - DAY), lte: new Date(at + DAY) },
      status: { in: HOLDING },
      ...(except && { id: { not: except } }),
    },
    select: { date: true, time: true, hours: true },
  });
  return near.some((other) => overlaps(trip, other));
}

/**
 * Runs `work` while nobody else can put a trip on the same yacht: looking whether the hours are free and saving the
 * trip happen as one, so two people asking at the same moment cannot both be given them. The database holds the lock
 * (one per yacht) and lets go of it when the transaction ends, however it ends.
 */
export const oneAtATime = <T>(serviceSlug: string, work: (tx: Tx) => Promise<T>): Promise<T> =>
  db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`trips:${serviceSlug}`}, 0))`;
      return work(tx);
    },
    // each read sees what was saved before the lock was given, not what there was when the transaction began
    { isolationLevel: "ReadCommitted" },
  );
