import { canCancelOrder } from "@/lib/booking";
import { NO_ASK, seatsOfBooking } from "@/lib/server/orders";
import { ApiError, body, route } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { log } from "@/lib/server/log";
import { refreshBookings } from "@/lib/server/refresh";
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
  let moved = {};
  if (asked) {
    const booking = await db.booking.findUnique({
      where: { id },
      select: { serviceSlug: true, yacht: true, askedDate: true, askedTime: true, askedHours: true, askedGuests: true, askedNote: true, askedAt: true },
    });
    if (!booking?.askedAt) throw new ApiError(409, "There is no change waiting on this booking.");
    // time has passed since it was asked for: the hours may have gone to somebody else meanwhile, so they are
    // checked again here, where the trip is actually moved
    if (asked === "approve" && booking.askedDate && booking.askedTime && booking.askedHours !== null) {
      const others = await db.booking.findMany({
        where: { serviceSlug: booking.serviceSlug, date: booking.askedDate, status: { not: "CANCELLED" }, id: { not: id } },
        select: { time: true, hours: true },
      });
      const start = (at: string) => Number(at.slice(0, 2)) * 60 + Number(at.slice(3, 5));
      const begins = start(booking.askedTime);
      const ends = begins + booking.askedHours * 60;
      if (others.some((o) => begins < start(o.time) + o.hours * 60 && start(o.time) < ends))
        throw new ApiError(409, "The boat is already out at those hours. Decline this one, or move the other trip first.");
      // and the boat may have been given fewer seats since they asked: it is never approved above what it holds
      const seats = await seatsOfBooking(booking.serviceSlug, booking.yacht);
      if (seats > 0 && (booking.askedGuests ?? 0) > seats)
        throw new ApiError(409, `This boat takes ${seats} guests, and they ask for ${booking.askedGuests}. Decline it, or give the boat more seats first.`);
    }
    moved =
      asked === "approve"
        ? {
            ...NO_ASK,
            ...(booking.askedDate && { date: booking.askedDate }),
            ...(booking.askedTime && { time: booking.askedTime }),
            ...(booking.askedHours !== null && { hours: booking.askedHours }),
            ...(booking.askedGuests !== null && { guests: booking.askedGuests }),
            ...(booking.askedNote !== null && { message: booking.askedNote }),
          }
        : NO_ASK;
  }
  await db.booking.update({ where: { id }, data: { ...rest, ...moved }, select: { id: true } });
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
