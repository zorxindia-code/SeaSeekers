import "server-only";
import { canCancelOrder, canChangeOrder, canDeleteOrder } from "@/lib/booking";
import { getService } from "@/lib/services";
import { seatsFor } from "@/lib/boats";
import { bookable } from "./boats";
import { getCustomer } from "./customer";
import { publishedSite } from "./site";
import { isTaken } from "./trips";
import { db } from "./db";

// What someone sees on /orders: the bookings they made while signed in with Google. Only their own rows are read, by
// the id in their cookie — never by the email address they typed, which anybody could type.
//
// The crew's own note on a booking, and the address it came from, are never read here: they are for the admin panel.

export type Order = {
  ref: string;
  serviceSlug: string;
  serviceTitle: string;
  yacht: string;
  date: string;
  time: string;
  hours: number;
  guests: number;
  message: string;
  status: "NEW" | "CONFIRMED" | "DONE" | "CANCELLED";
  madeAt: Date;
  /** how many guests the boat takes; 0 when nobody has filled it in, and then nothing is refused */
  seats: number;
  /** the change they have asked for, while the crew have not answered it; null when there is none */
  asked: AskedChange | null;
};

/** A change waiting on the crew: what the trip would become, and when it was asked for */
export type AskedChange = { date: string; time: string; hours: number; guests: number; message: string; at: Date };

/** "slug|Boat name" back into its two parts; a boat name may hold a "|", the service's address may not */
const split = (key: string): [string, string] => [key.slice(0, key.indexOf("|")), key.slice(key.indexOf("|") + 1)];

/** The bookings of the person signed in, newest first; null when nobody is signed in */
export async function myOrders(): Promise<{ customer: { name: string; email: string }; orders: Order[] } | null> {
  const customer = await getCustomer();
  if (!customer) return null;
  const rows = await db.booking.findMany({
    where: { customerId: customer.id },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 100,
    select: {
      ref: true,
      serviceSlug: true,
      serviceTitle: true,
      yacht: true,
      date: true,
      time: true,
      hours: true,
      guests: true,
      message: true,
      status: true,
      createdAt: true,
      askedDate: true,
      askedTime: true,
      askedHours: true,
      askedGuests: true,
      askedNote: true,
      askedAt: true,
    },
  });
  // how many each of those boats holds, so the form on the card can say it and offer no more. One lookup per boat,
  // however many bookings there are of it, and both reads behind it are kept with the pages.
  const boats = [...new Set(rows.map((r) => `${r.serviceSlug}|${r.yacht}`))];
  const seats = new Map(await Promise.all(boats.map(async (key) => [key, await seatsOfBooking(...split(key))] as const)));

  return {
    customer: { name: customer.name, email: customer.email },
    orders: rows.map(({ date, createdAt, askedDate, askedTime, askedHours, askedGuests, askedNote, askedAt, ...rest }) => ({
      ...rest,
      // the day is kept without a time of day; read it back as the day it is, not as the day here
      date: date.toISOString().slice(0, 10),
      madeAt: createdAt,
      seats: seats.get(`${rest.serviceSlug}|${rest.yacht}`) ?? 0,
      asked:
        askedAt && askedDate && askedTime && askedHours !== null && askedGuests !== null
          ? { date: askedDate.toISOString().slice(0, 10), time: askedTime, hours: askedHours, guests: askedGuests, message: askedNote ?? "", at: askedAt }
          : null,
    })),
  };
}

/** How many bookings a customer has: the count shown beside "My Orders" in the menu */
export const countOrdersOf = (customerId: string) => db.booking.count({ where: { customerId } });

/** The booking of this number that belongs to the person signed in, or null: never anybody else's */
async function mine(ref: string) {
  const customer = await getCustomer();
  if (!customer) return null;
  const booking = await db.booking.findFirst({
    where: { ref, customerId: customer.id },
    select: {
      serviceSlug: true,
      id: true,
      ref: true,
      status: true,
      serviceTitle: true,
      yacht: true,
      name: true,
      date: true,
      time: true,
      hours: true,
      guests: true,
    },
  });
  return booking && { ...booking, customerId: customer.id };
}

/** What the crew's phones are told of a booking: whose it is, and the trip as it stood */
const tripOf = (b: NonNullable<Awaited<ReturnType<typeof mine>>>) => ({
  ref: b.ref,
  name: b.name,
  serviceTitle: b.serviceTitle,
  yacht: b.yacht,
  date: b.date.toISOString().slice(0, 10),
  time: b.time,
  hours: b.hours,
  guests: b.guests,
});
export type OrderTrip = ReturnType<typeof tripOf>;

export type OrderChange = { date: string; time: string; hours: number; guests: number; message: string };

/**
 * How many people the boat of a booking takes: its own capacity from the Boats page, or what the yacht page says.
 * 0 when nobody has filled either in — then nothing is refused, as before.
 */
export async function seatsOfBooking(serviceSlug: string, yacht: string): Promise<number> {
  const site = await publishedSite();
  const service = getService(site, serviceSlug);
  if (!service) return 0; // the service is gone: their booking is not held to a boat that is no longer offered
  return seatsFor(await bookable(service, site), yacht);
}

/**
 * Asks for a booking of one's own to be changed. Nothing of the trip itself moves: the day, the time and the rest
 * stay as the crew confirmed them, and what was asked for is kept beside the booking until they approve it. That is
 * the point of it — a boat somebody is holding does not move out from under them, and the crew are told rather than
 * finding a different time on their list.
 *
 * Asking again replaces the earlier ask. Returns null when there is no such booking of theirs, "closed" when it is
 * over or cancelled, "taken" when the boat is already out at those hours, and `{ seats }` when they ask for more
 * guests than the boat holds.
 */
export async function askToChangeMyOrder(
  ref: string,
  data: OrderChange,
): Promise<{ id: string; status: Order["status"]; trip: OrderTrip } | null | "closed" | "taken" | { seats: number }> {
  const booking = await mine(ref);
  if (!booking) return null;
  if (!canChangeOrder(booking.status)) return "closed";
  // the boat holds what it holds: asking for more guests than there are seats is turned down here, exactly as it is
  // when the booking is first made
  const seats = await seatsOfBooking(booking.serviceSlug, booking.yacht);
  if (seats > 0 && data.guests > seats) return { seats };
  // no point asking for hours the boat is already out for: it is turned down here rather than by the crew later
  const day = new Date(`${data.date}T00:00:00Z`);
  if (await isTaken({ serviceSlug: booking.serviceSlug, date: day, time: data.time, hours: data.hours }, booking.id)) return "taken";
  await db.booking.update({
    where: { id: booking.id },
    data: { askedDate: day, askedTime: data.time, askedHours: data.hours, askedGuests: data.guests, askedNote: data.message, askedAt: new Date() },
    select: { id: true },
  });
  return { id: booking.id, status: booking.status, trip: tripOf(booking) };
}

/** Every field of an ask, emptied: what is left behind once it has been answered, approved or not */
export const NO_ASK = { askedDate: null, askedTime: null, askedHours: null, askedGuests: null, askedNote: null, askedAt: null };

/** Nothing of it is wanted after all: the ask is dropped and the booking stands as it was */
export async function dropMyChangeRequest(ref: string): Promise<{ id: string } | null> {
  const booking = await mine(ref);
  if (!booking) return null;
  await db.booking.update({ where: { id: booking.id }, data: NO_ASK, select: { id: true } });
  return { id: booking.id };
}

/**
 * Takes a booking of one's own away. A trip the crew has confirmed is not deleted: it is cancelled first, so the crew
 * hears of it and the boat is free again. Returns null when there is no such booking of theirs, "confirmed" when it
 * is one the crew is holding.
 */
export async function deleteMyOrder(ref: string): Promise<{ id: string; status: Order["status"]; trip: OrderTrip } | null | "confirmed"> {
  const booking = await mine(ref);
  if (!booking) return null;
  if (!canDeleteOrder(booking.status)) return "confirmed";
  // by id, and only after it was read as theirs: a booking of anybody else's is never touched
  await db.booking.deleteMany({ where: { id: booking.id, customerId: booking.customerId } });
  return { id: booking.id, status: booking.status, trip: tripOf(booking) };
}

/**
 * Calls off a booking of one's own: the crew keeps the row and sees that it is cancelled. Returns null when there is
 * no such booking of theirs, "closed" when it is already cancelled or over.
 */
export async function cancelMyOrder(ref: string): Promise<{ id: string; trip: OrderTrip } | null | "closed"> {
  const booking = await mine(ref);
  if (!booking) return null;
  if (!canCancelOrder(booking.status)) return "closed";
  await db.booking.update({ where: { id: booking.id }, data: { status: "CANCELLED" }, select: { id: true } });
  return { id: booking.id, trip: tripOf(booking) };
}
