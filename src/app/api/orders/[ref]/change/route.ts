import { ApiError, openRoute } from "@/lib/server/api";
import { log } from "@/lib/server/log";
import { sameOrigin } from "@/lib/server/origin";
import { dropMyChangeRequest } from "@/lib/server/orders";
import { refreshBookings } from "@/lib/server/refresh";

// Taking back a change one has asked for. The ask itself is made by PATCHing the booking; this only drops it again,
// for somebody who has thought better of it before the crew have answered. The booking is untouched either way.

export const DELETE = openRoute<{ ref: string }>(async (request, { ref }) => {
  if (!sameOrigin(request)) throw new ApiError(403, "Not allowed from another site");
  if (!/^SS-[A-Z0-9]{4,12}$/.test(ref)) throw new ApiError(404, "Not found");
  const dropped = await dropMyChangeRequest(ref);
  if (!dropped) throw new ApiError(404, "We cannot find that booking");
  refreshBookings();
  log.info({ bookingId: dropped.id, ref }, "change request taken back by the customer");
});
