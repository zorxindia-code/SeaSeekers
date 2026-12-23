import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { BookingRow } from "@/components/studio/BookingList";
import { dayLabel, hoursLabel, likeText, pageNumber, STATUSES, timeLabel, type BookingStatus } from "@/lib/booking";
import { fleetPhotos } from "@/lib/fleet";
import { defaults } from "@/lib/studio/defaults";
import { cacheLife, cacheTag } from "next/cache";
import { listBoats } from "./boats";
import { db } from "./db";
import { BOOKINGS_TAG, STUDIO_TAG, UNTIL_CHANGED_OR_SOON } from "./refresh";
import { getSections } from "./studio";

// Kept until they change: a booking sent from the website drops them (refreshBookings), and so does every change in the
// admin panel (refreshStudio).
function untilBooked() {
  cacheTag(STUDIO_TAG, BOOKINGS_TAG);
  cacheLife(UNTIL_CHANGED_OR_SOON);
}

const PER_PAGE = 20;
const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dubai" });

/** For wa.me: digits with the country code. A number written the local way (050 123 4567) is taken as one of the UAE */
const international = (phone: string) => {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) return digits.slice(2);
  return !phone.trim().startsWith("+") && digits.startsWith("0") ? `971${digits.slice(1)}` : digits;
};

const row = (b: Omit<Prisma.BookingModel, "customerId">): BookingRow => ({
  id: b.id,
  ref: b.ref,
  service: b.serviceTitle,
  serviceSlug: b.serviceSlug,
  yacht: b.yacht,
  name: b.name,
  email: b.email,
  phone: b.phone,
  when: `${dayLabel(b.date.toISOString().slice(0, 10))}, ${timeLabel(b.time)}`,
  duration: hoursLabel(b.hours),
  guests: b.guests,
  message: b.message,
  status: b.status,
  note: b.note,
  received: when.format(b.createdAt),
  chat: international(b.phone),
  // a change the customer has asked for: the trip has not moved, and it will not until it is approved here
  asked:
    b.askedAt && b.askedDate && b.askedTime && b.askedHours !== null && b.askedGuests !== null
      ? {
          when: `${dayLabel(b.askedDate.toISOString().slice(0, 10))}, ${timeLabel(b.askedTime)}`,
          duration: hoursLabel(b.askedHours),
          guests: b.askedGuests,
          message: b.askedNote ?? "",
          at: when.format(b.askedAt),
        }
      : null,
});

/** What the crew has taken off their list is left out of their own pages, and kept for the customer */
const onTheList = { hiddenAt: null } as const;

export async function countBookings() {
  "use cache";
  untilBooked();
  const groups = await db.booking.groupBy({ by: ["status"], where: onTheList, _count: { _all: true } });
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<BookingStatus, number>;
  for (const g of groups) counts[g.status] = g._count._all;
  return { ...counts, all: Object.values(counts).reduce((a, b) => a + b, 0) };
}

export async function countNewBookings() {
  "use cache";
  untilBooked();
  return db.booking.count({ where: { ...onTheList, status: "NEW" } });
}

export async function latestBookings(take = 5) {
  "use cache";
  untilBooked();
  return (await db.booking.findMany({ where: onTheList, orderBy: { createdAt: "desc" }, take })).map(row);
}

export async function findBookings({ status, search, page }: { status?: BookingStatus; search: string; page: number }) {
  "use cache";
  untilBooked();
  const text = likeText(search);
  const where: Prisma.BookingWhereInput = {
    ...onTheList,
    status,
    OR: text
      ? (["ref", "name", "email", "phone", "serviceTitle"] as const).map((key) => ({ [key]: { contains: text, mode: "insensitive" as const } }))
      : undefined,
  };
  const pageOf = (at: number) => db.booking.findMany({ where, orderBy: { createdAt: "desc" }, skip: (at - 1) * PER_PAGE, take: PER_PAGE });
  // the count and the page asked for together: one round trip to the database, not two
  const wanted = pageNumber(page);
  const [total, found] = await Promise.all([db.booking.count({ where }), pageOf(wanted)]);
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const at = Math.min(wanted, pages); // past the last page: the last one
  const rows = at === wanted ? found : await pageOf(at);
  return { rows: rows.map(row), total, pages, page: at };
}

/**
 * A page of bookings as the Bookings page shows them: each with a cover, the boat that was booked, else its service as
 * its page opens, else the starting photo of a service that was deleted since. Used by the page and by its search.
 */
export async function bookingsPage(query: { status?: BookingStatus; search: string; page: number }) {
  const [found, sections, boats] = await Promise.all([findBookings(query), getSections(), listBoats()]);
  const services = [...sections["services.items"].value.items, ...defaults["services.items"].items];
  const cover = (slug: string, yacht: string) => {
    const boat = yacht ? boats.find((x) => x.serviceSlug === slug && x.name === yacht && x.photo) : undefined;
    if (boat) return boat.photo;
    const s = services.find((x) => x.slug === slug);
    return s ? (fleetPhotos(slug, s.photos as string[])[0] ?? "") : "";
  };
  return { ...found, rows: found.rows.map((b) => ({ ...b, photo: cover(b.serviceSlug, b.yacht) })) };
}

export type BookingsPage = Awaited<ReturnType<typeof bookingsPage>>;
