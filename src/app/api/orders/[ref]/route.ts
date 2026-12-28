import { after } from "next/server";
import { dubaiDay, hasPassed } from "@/lib/booking";
import { ApiError, body, openRoute } from "@/lib/server/api";
import { log } from "@/lib/server/log";
import { sameOrigin } from "@/lib/server/origin";
import { askToChangeMyOrder, cancelMyOrder, deleteMyOrder } from "@/lib/server/orders";
import { alertCancelled, alertChangeAsked } from "@/lib/server/push";
import { refreshBookings } from "@/lib/server/refresh";
import { orderPatchSchema } from "@/lib/server/validate";

// What someone may do with a booking of their own, from /orders: ask for another day, time, length or number of
// guests, or take it away. Who it belongs to is read from the cookie, never from the address: another person's number
// is "not found", the same answer as a number that was never made, so nobody can find out whose it is.
//
// A change is asked for, not made. The trip stays as it is until the crew approve it in the admin panel, so a boat
// they are holding is never moved by the person who booked it.

const DAY = 24 * 60 * 60 * 1000;

/** The booking number out of /api/orders/<ref>, in the shape they are made in (SS-7K2M9Q) */
function refOf(ref: string) {
  if (!/^SS-[A-Z0-9]{4,12}$/.test(ref)) throw new ApiError(404, "Not found");
  return ref;
}

const guard = (request: Request) => {
  if (!sameOrigin(request)) throw new ApiError(403, "Not allowed from another site");
};

export const PATCH = openRoute<{ ref: string }>(async (request, { ref: given }) => {
  guard(request);
  const ref = refOf(given);
  const data = await body(request, orderPatchSchema);
  const today = dubaiDay(new Date());
  const last = dubaiDay(new Date(Date.now() + 366 * DAY));
  if (data.date < today || data.date > last)
    throw new ApiError(422, "Some fields need another look", { date: data.date < today ? "Choose today or a later day" : "Choose a day within a year" });

  if (hasPassed(data.date, data.time))
    throw new ApiError(422, "That time has already passed today. Please choose a later time.", { time: "Already passed — choose a later time" });

  const asked = await askToChangeMyOrder(ref, data);
  if (!asked) throw new ApiError(404, "We cannot find that booking");
  if (asked === "closed") throw new ApiError(409, "This booking is over. Write to us on WhatsApp and our captain will help.");
  if (typeof asked === "object" && "seats" in asked)
    throw new ApiError(422, "Some fields need another look", {
      guests: `This boat takes ${asked.seats} guests. For more, write to us on WhatsApp.`,
    });
  if (asked === "taken") throw new ApiError(409, "That boat is already out at that time. Please choose another day or time.", { time: "Already booked — choose another time" });
  refreshBookings(); // the admin panel shows the ask on its next page
  log.info({ bookingId: asked.id, ref }, "change asked for by the customer");
  after(() => alertChangeAsked(asked.trip, data)); // after the answer: a slow push service never keeps anyone waiting
  return { ok: true, status: asked.status };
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
  after(() => alertCancelled(cancelled.trip));
});

export const DELETE = openRoute<{ ref: string }>(async (request, { ref: asked }) => {
  guard(request);
  const ref = refOf(asked);
  const gone = await deleteMyOrder(ref);
  if (!gone) throw new ApiError(404, "We cannot find that booking");
  if (gone === "confirmed")
    throw new ApiError(409, "Our captain has confirmed this trip, so it cannot be deleted. Cancel it first and we will know.");
  refreshBookings();
  log.info({ bookingId: gone.id, ref }, "booking deleted by the customer");
  // one the crew had not answered yet goes off their list without a trace: they are told, as for a cancelled one
  if (gone.status === "NEW") after(() => alertCancelled(gone.trip, true));
});

