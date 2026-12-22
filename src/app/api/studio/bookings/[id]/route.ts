import { canCancelOrder } from "@/lib/booking";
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

export const PATCH = route<{ id: string }>(async (request, { user, params }) => {
  const id = idOf(params.id);
  const data = await body(request, bookingPatchSchema);
  await db.booking.update({ where: { id }, data, select: { id: true } });
  refreshBookings();
  log.info({ userId: user.id, bookingId: id, status: data.status }, "booking changed");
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
