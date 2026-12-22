import "server-only";
import { canCancelOrder, canChangeOrder, canDeleteOrder } from "@/lib/booking";
import { getCustomer } from "./customer";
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
};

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
    },
  });
  return {
    customer: { name: customer.name, email: customer.email },
    orders: rows.map(({ date, createdAt, ...rest }) => ({
      ...rest,
      // the day is kept without a time of day; read it back as the day it is, not as the day here
      date: date.toISOString().slice(0, 10),
      madeAt: createdAt,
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
    },
  });
  return booking && { ...booking, customerId: customer.id };
}

export type OrderChange = { date: string; time: string; hours: number; guests: number; message: string };

/**
 * Changes a booking of one's own. A confirmed one goes back to new: the time it was confirmed for is not the time any
 * more, so the crew confirms it again. Returns null when there is no such booking of theirs, "closed" when it is over
 * or cancelled.
 */
export async function changeMyOrder(ref: string, data: OrderChange): Promise<{ id: string; status: Order["status"] } | null | "closed" | "taken"> {
  const booking = await mine(ref);
  if (!booking) return null;
  if (!canChangeOrder(booking.status)) return "closed";
  // the boat cannot be in two places at once: another trip of its own at those hours turns this change down
  const day = new Date(`${data.date}T00:00:00Z`);
  const taken = await db.booking.findMany({
    where: { serviceSlug: booking.serviceSlug, date: day, status: { not: "CANCELLED" }, id: { not: booking.id } },
    select: { time: true, hours: true },
  });
  const start = (at: string) => Number(at.slice(0, 2)) * 60 + Number(at.slice(3, 5));
  const from = start(data.time);
  const until = from + data.hours * 60;
  if (taken.some((t) => from < start(t.time) + t.hours * 60 && start(t.time) < until)) return "taken";
  const status = booking.status === "CONFIRMED" ? "NEW" : booking.status;
  await db.booking.update({
    where: { id: booking.id },
    data: { ...data, date: new Date(`${data.date}T00:00:00Z`), status },
    select: { id: true },
  });
  return { id: booking.id, status };
}

/**
 * Takes a booking of one's own away. A trip the crew has confirmed is not deleted: it is cancelled first, so the crew
 * hears of it and the boat is free again. Returns null when there is no such booking of theirs, "confirmed" when it
 * is one the crew is holding.
 */
export async function deleteMyOrder(ref: string): Promise<{ id: string } | null | "confirmed"> {
  const booking = await mine(ref);
  if (!booking) return null;
  if (!canDeleteOrder(booking.status)) return "confirmed";
  // by id, and only after it was read as theirs: a booking of anybody else's is never touched
  await db.booking.deleteMany({ where: { id: booking.id, customerId: booking.customerId } });
  return { id: booking.id };
}

/**
 * Calls off a booking of one's own: the crew keeps the row and sees that it is cancelled. Returns null when there is
 * no such booking of theirs, "closed" when it is already cancelled or over.
 */
export async function cancelMyOrder(ref: string): Promise<{ id: string } | null | "closed"> {
  const booking = await mine(ref);
  if (!booking) return null;
  if (!canCancelOrder(booking.status)) return "closed";
  await db.booking.update({ where: { id: booking.id }, data: { status: "CANCELLED" }, select: { id: true } });
  return { id: booking.id };
}
