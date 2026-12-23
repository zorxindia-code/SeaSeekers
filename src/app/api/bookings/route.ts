import { randomInt } from "node:crypto";
import { after } from "next/server";
import { bookingMessage, dubaiDay } from "@/lib/booking";
import { whatsapp } from "@/lib/links";
import { ApiError, body, clientIp, openRoute } from "@/lib/server/api";
import { getCustomer, googleLogin } from "@/lib/server/customer";
import { db } from "@/lib/server/db";
import { log } from "@/lib/server/log";
import { sameOrigin } from "@/lib/server/origin";
import { alertNewBooking } from "@/lib/server/push";
import { refreshBookings } from "@/lib/server/refresh";
import { publishedSite } from "@/lib/server/site";
import { bookingSchema } from "@/lib/server/validate";
import { seatsFor } from "@/lib/boats";
import { bookable } from "@/lib/server/boats";
import { getService } from "@/lib/services";

const MINUTE = 60 * 1000;
const PER_QUARTER = 5;
const PER_DAY = 20;

/** Without the letters and digits that are easily mixed up */
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newRef = () => `SS-${Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join("")}`;


/** The booking form of a service: kept for the studio, and answered with the WhatsApp chat to go on in */
export const POST = openRoute(async (request) => {
  if (!sameOrigin(request)) throw new ApiError(403, "Not allowed from another site");
  const { website, ...data } = await body(request, bookingSchema);
  // people do not see this field, programs fill it in: nothing is kept, and they are not told
  if (website) return { ref: newRef(), whatsapp: "" };

  const customer = googleLogin() ? await getCustomer() : null;
  if (googleLogin() && !customer) throw new ApiError(401, "Please sign in with Google to book");
  if (customer) data.email = customer.email; // verified by Google: not what the form may say

  const site = await publishedSite();
  const service = getService(site, data.service);
  if (!service) throw new ApiError(422, "This service is not offered any more");
  const boats = await bookable(service, site);
  if (data.yacht && !boats.some((b) => b.name === data.yacht))
    throw new ApiError(422, "Some fields need another look", { yacht: "Choose one from the list" });
  // a boat holds what it holds: one more guest than there are seats is turned down here, not found out at the marina
  const seats = seatsFor(boats, data.yacht);
  if (seats > 0 && data.guests > seats)
    throw new ApiError(422, "Some fields need another look", {
      guests: `${data.yacht || service.title} takes ${seats} guests. For more, write to us on WhatsApp.`,
    });
  // a yacht with hour packages is booked for one of them (the form offers only those)
  const lengths = (service.packages ?? []).map((p) => Number(p.hours));
  if (lengths.length && !lengths.includes(data.hours))
    throw new ApiError(422, "Some fields need another look", { hours: "Choose one of the packages" });
  const today = dubaiDay(new Date());
  const last = dubaiDay(new Date(Date.now() + 366 * 24 * 60 * MINUTE));
  if (data.date < today || data.date > last)
    throw new ApiError(422, "Some fields need another look", { date: data.date < today ? "Choose today or a later day" : "Choose a day within a year" });

  // one boat, one trip at a time: a day already taken at those hours cannot be booked again
  const day = new Date(`${data.date}T00:00:00Z`);
  const taken = await db.booking.findMany({
    where: { serviceSlug: data.service, date: day, status: { not: "CANCELLED" } },
    select: { time: true, hours: true },
  });
  const start = (at: string) => Number(at.slice(0, 2)) * 60 + Number(at.slice(3, 5));
  const from = start(data.time);
  const until = from + data.hours * 60;
  if (taken.some((b) => from < start(b.time) + b.hours * 60 && start(b.time) < until))
    throw new ApiError(409, "That boat is already out at that time. Please choose another day or time.", {
      time: "Already booked — choose another time",
    });

  const ip = clientIp(request);
  const since = (minutes: number) => ({ ip, createdAt: { gt: new Date(Date.now() - minutes * MINUTE) } });
  const [lately, inADay] = await Promise.all([db.booking.count({ where: since(15) }), db.booking.count({ where: since(24 * 60) })]);
  if (lately >= PER_QUARTER || inADay >= PER_DAY) {
    log.warn({ ip, lately, inADay }, "booking blocked");
    throw new ApiError(429, "Too many bookings from here. Wait a little, or write to us on WhatsApp.");
  }

  const { service: serviceSlug, date, ...rest } = data;
  const record = { ...rest, serviceSlug, serviceTitle: service.title, date: new Date(`${date}T00:00:00Z`), ip, ...(customer && { customerId: customer.id }) };
  const { ref, id } = await create(record);
  log.info({ bookingId: id, ref }, "booking received");
  refreshBookings(); // the admin panel shows it on its next page
  // and the admins who turned alerts on hear of it on their phone. After the answer, never before it: a push service
  // that is slow or down must not keep a customer waiting, and must not fail a booking that is already saved.
  after(() =>
    alertNewBooking({
      ref,
      name: rest.name,
      serviceTitle: service.title,
      yacht: rest.yacht,
      date,
      time: rest.time,
      hours: rest.hours,
      guests: rest.guests,
    }),
  );
  const { business } = site.content;
  const text = bookingMessage(business.name, { ...rest, ref, date, serviceTitle: service.title });
  return { ref, whatsapp: `${whatsapp(business)}&text=${encodeURIComponent(text)}` };
});

type Record = Omit<Parameters<typeof db.booking.create>[0]["data"], "ref" | "customer">;

async function create(data: Record) {
  for (let tries = 0; ; tries++) {
    try {
      return await db.booking.create({ data: { ...data, ref: newRef() }, select: { id: true, ref: true } });
    } catch (error) {
      if ((error as { code?: string }).code !== "P2002" || tries > 3) throw error; // the number is taken: another one
    }
  }
}
