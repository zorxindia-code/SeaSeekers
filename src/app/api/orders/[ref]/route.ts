import { dubaiDay } from "@/lib/booking";
import { ApiError, body, openRoute } from "@/lib/server/api";
import { log } from "@/lib/server/log";
import { sameOrigin } from "@/lib/server/origin";
import { cancelMyOrder, changeMyOrder, deleteMyOrder } from "@/lib/server/orders";
import { refreshBookings } from "@/lib/server/refresh";
import { orderPatchSchema } from "@/lib/server/validate";

// What someone may do with a booking of their own, from /orders: change the day, the time, how long and how many, or
// take it away. Who it belongs to is read from the cookie, never from the address: another person's number is "not
// found", the same answer as a number that was never made, so nobody can find out whose it is.

const DAY = 24 * 60 * 60 * 1000;

/** The booking number out of /api/orders/<ref>, in the shape they are made in (SS-7K2M9Q) */
function refOf(ref: string) {
  if (!/^SS-[A-Z0-9]{4,12}$/.test(ref)) throw new ApiError(404, "Not found");
  return ref;
}

const guard = (request: Request) => {
  if (!sameOrigin(request)) throw new ApiError(403, "Not allowed from another site");
};

export const PATCH = openRoute<{ ref: string }>(async (request, { ref: asked }) => {
  guard(request);
  const ref = refOf(asked);
  const data = await body(request, orderPatchSchema);
  const today = dubaiDay(new Date());
  const last = dubaiDay(new Date(Date.now() + 366 * DAY));
  if (data.date < today || data.date > last)
    throw new ApiError(422, "Some fields need another look", { date: data.date < today ? "Choose today or a later day" : "Choose a day within a year" });

  const changed = await changeMyOrder(ref, data);
  if (!changed) throw new ApiError(404, "We cannot find that booking");
  if (changed === "closed") throw new ApiError(409, "This booking is over. Write to us on WhatsApp and our crew will help.");
  if (changed === "taken") throw new ApiError(409, "That boat is already out at that time. Please choose another day or time.", { time: "Already booked — choose another time" });
  refreshBookings(); // the admin panel shows the new time on its next page
  log.info({ bookingId: changed.id, ref }, "booking changed by the customer");
  return { ok: true, status: changed.status };
});

/** Calling a booking off: the crew keeps it, marked cancelled, and the boat is free again */
export const POST = openRoute<{ ref: string }>(async (request, { ref: asked }) => {
  guard(request);
  const ref = refOf(asked);
  const cancelled = await cancelMyOrder(ref);
  if (!cancelled) throw new ApiError(404, "We cannot find that booking");
  if (cancelled === "closed") throw new ApiError(409, "This booking is already cancelled or over.");
  refreshBookings();
  log.info({ bookingId: cancelled.id, ref }, "booking cancelled by the customer");
});

export const DELETE = openRoute<{ ref: string }>(async (request, { ref: asked }) => {
  guard(request);
  const ref = refOf(asked);
  const gone = await deleteMyOrder(ref);
  if (!gone) throw new ApiError(404, "We cannot find that booking");
  if (gone === "confirmed")
    throw new ApiError(409, "Our crew has confirmed this trip, so it cannot be deleted. Cancel it first and we will know.");
  refreshBookings();
  log.info({ bookingId: gone.id, ref }, "booking deleted by the customer");
});

