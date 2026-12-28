import { NO_ASK, seatsOfBooking } from "@/lib/server/orders";
import { canCancelOrder, HOLDING } from "@/lib/booking";
import { ApiError, body, route } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { log } from "@/lib/server/log";
import { refreshBookings } from "@/lib/server/refresh";
import { isTaken, oneAtATime } from "@/lib/server/trips";
import { bookingPatchSchema, uuidSchema } from "@/lib/server/validate";

/** Names and phone numbers of customers: admins only. Only what is read from the bookings is dropped (refreshBookings). */
const admin = { role: "ADMIN" as const, changes: false };

const idOf = (id: string) => {
  if (!uuidSchema.safeParse(id).success) throw new ApiError(404, "Not found");
  return id;
};

/**
 * The crew's own changes to a booking, and their answer to a change the customer has asked for. Approving is the
 * only thing that moves a trip: the hours the customer asked for are written onto the booking itself and the ask is
 * cleared. Declining clears it and leaves the trip where it was. Either way the customer sees the answer on /orders.
 */
export const PATCH = route<{ id: string }>(async (request, { user, params }) => {
  const id = idOf(params.id);
  const { asked, ...rest } = await body(request, bookingPatchSchema);
  const found = await db.booking.findUnique({ where: { id }, select: { serviceSlug: true, yacht: true } });
  if (!found) throw new ApiError(404, "Not found");
  // read before the hours are held below, so nobody waits for it
  const seats = asked === "approve" ? await seatsOfBooking(found.serviceSlug, found.yacht) : 0;

  await oneAtATime(found.serviceSlug, async (tx) => {
    const booking = await tx.booking.findUnique({
      where: { id },
      select: { status: true, date: true, time: true, hours: true, askedDate: true, askedTime: true, askedHours: true, askedGuests: true, askedNote: true, askedAt: true },
    });
    if (!booking) throw new ApiError(404, "Not found");
    if (asked && !booking.askedAt) throw new ApiError(409, "There is no change waiting on this booking.");
    // the boat may have been given fewer seats since they asked: it is never approved above what it holds
    if (asked === "approve" && seats > 0 && (booking.askedGuests ?? 0) > seats)
      throw new ApiError(409, `This boat takes ${seats} guests, and they ask for ${booking.askedGuests}. Decline it, or give the boat more seats first.`);
    const moved =
      asked === "approve"
        ? {
            ...NO_ASK,
            ...(booking.askedDate && { date: booking.askedDate }),
            ...(booking.askedTime && { time: booking.askedTime }),
            ...(booking.askedHours !== null && { hours: booking.askedHours }),
            ...(booking.askedGuests !== null && { guests: booking.askedGuests }),
            ...(booking.askedNote !== null && { message: booking.askedNote }),
          }
        : asked
          ? NO_ASK
          : {};
    // The hours may have gone to somebody else meanwhile, so they are checked again wherever a trip is put on the water:
    // one that is moved, and one that was cancelled (or over) and is taken up again.
    const status = rest.status ?? booking.status;
    const holds = HOLDING.includes(status);
    if (holds && (asked === "approve" || !HOLDING.includes(booking.status))) {
      const { date, time, hours } = { ...booking, ...moved };
      if (await isTaken({ serviceSlug: found.serviceSlug, date, time, hours }, id, tx))
        throw new ApiError(
          409,
          asked === "approve"
            ? "The boat is already out at those hours. Decline this one, or move the other trip first."
            : "The boat has another trip at those hours now, so this booking cannot be taken up again. Cancel or move the other one first.",
        );
    }
    await tx.booking.update({ where: { id }, data: { ...rest, ...moved }, select: { id: true } });
  });
  refreshBookings();
  log.info({ userId: user.id, bookingId: id, status: rest.status, asked }, "booking changed");
}, admin);

/**
 * Taking a booking off the crew's list. The row itself stays: the customer made this booking and goes on seeing it on
 * /orders, where only they can delete it for good. One they were still waiting on is marked cancelled, so they are
 * told rather than left with a trip nobody is coming for.
 */
export const DELETE = route<{ id: string }>(async (_request, { user, params }) => {
  const id = idOf(params.id);
  // already gone (taken off in another tab, or a second click): the same answer, it is not on the list any more
  const booking = await db.booking.findUnique({ where: { id }, select: { status: true, hiddenAt: true } });
  if (booking && !booking.hiddenAt) {
    await db.booking.update({
      where: { id },
      data: { hiddenAt: new Date(), ...(canCancelOrder(booking.status) && { status: "CANCELLED" as const }) },
      select: { id: true },
    });
  }
  refreshBookings();
  log.info({ userId: user.id, bookingId: id }, "booking taken off the crew's list");
}, admin);
