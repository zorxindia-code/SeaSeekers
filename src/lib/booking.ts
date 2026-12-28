// What the booking form asks for, shared by the form, the API and the studio

/**
 * What was typed in a search, for a database LIKE: "%" and "_" are looked for as they are, not as "anything", and the
 * NUL character, which PostgreSQL refuses, is left out.
 */
export const likeText = (s: string) => s.replace(/\0/g, "").trim().replace(/[\\%_]/g, "\\$&");

/** A page number out of an address: whole, from 1, and never more than the database can count */
export const pageNumber = (n: number) => Math.min(1_000_000, Math.max(1, Math.floor(n) || 1));

export const STATUSES = ["NEW", "CONFIRMED", "DONE", "CANCELLED"] as const;
export type BookingStatus = (typeof STATUSES)[number];
/**
 * The bookings that hold a yacht's hours. One the crew have marked done holds none, even if its hours are not over: a
 * full day is 24 hours, and a trip that comes back early gives the rest of them back the moment it is marked.
 */
export const HOLDING: BookingStatus[] = ["NEW", "CONFIRMED"];
export const STATUS_LABEL: Record<BookingStatus, string> = { NEW: "New", CONFIRMED: "Confirmed", DONE: "Done", CANCELLED: "Cancelled" };

/**
 * What someone may do with a booking of their own, on /orders.
 *
 * A trip our crew has confirmed is not deleted: the boat and the crew are held for it, and a booking that disappeared
 * would leave nobody knowing. It is cancelled first, which tells the crew; once it is cancelled (or over) it can go.
 */
export const canChangeOrder = (status: BookingStatus) => status === "NEW" || status === "CONFIRMED";
export const canCancelOrder = (status: BookingStatus) => status === "NEW" || status === "CONFIRMED";
export const canDeleteOrder = (status: BookingStatus) => status !== "CONFIRMED";

export const MAX_GUESTS = 50;
/** Hours on the water; 24 is the whole day */
export const HOURS = [1, 2, 3, 4, 5, 6, 8, 10, 24] as const;
export const hoursLabel = (h: number) => (h === 24 ? "Full day" : h === 1 ? "1 hour" : `${h} hours`);

/** The date in Dubai, 2026-11-25 */
export const dubaiDay = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(at);

/** Has that time in Dubai (always UTC+4, no summer time) already gone by? */
export const hasPassed = (date: string, time: string, now = Date.now()) => Date.parse(`${date}T${time}:00+04:00`) <= now;

/** Do two trips of one yacht share any time? `date` is the day at midnight UTC, as it is kept. One may start as the other ends. */
export function overlaps(a: { date: Date; time: string; hours: number }, b: { date: Date; time: string; hours: number }) {
  const span = ({ date, time, hours }: typeof a) => {
    const [h, m] = time.split(":").map(Number);
    const from = date.getTime() / 60_000 + h * 60 + m;
    return [from, from + hours * 60] as const;
  };
  const [aFrom, aTo] = span(a);
  const [bFrom, bTo] = span(b);
  return aFrom < bTo && bFrom < aTo;
}

const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** 2026-11-25 → Wed, 25 Nov 2026 */
export const dayLabel = (iso: string) => day.format(new Date(`${iso}T00:00:00Z`));

/** "16:00" (as it is kept) → "4:00 PM" (as it is shown and sent) */
export function timeLabel(time: string) {
  const [h, m] = time.split(":").map(Number);
  if (!Number.isInteger(h) || !Number.isInteger(m)) return time;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** 4, 30, "PM" → "16:30" */
export const time24 = (hour12: number, minute: number, half: "AM" | "PM") =>
  `${String((hour12 % 12) + (half === "PM" ? 12 : 0)).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

/** When a trip that sets off at "16:00" and runs 3 hours comes back: "19:00". Past midnight it wraps round the clock. */
export function endTime(start: string, hours: number) {
  const [h, m] = start.split(":").map(Number);
  if (!Number.isInteger(h) || !Number.isInteger(m) || !Number.isFinite(hours)) return start;
  const mins = (((h * 60 + m + Math.round(hours * 60)) % 1440) + 1440) % 1440;
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
}

/** The hours of a trip as a guest reads them: "4:00 PM – 7:00 PM", and a whole day as the day it is */
export const spanLabel = (start: string, hours: number) =>
  hours >= 24 ? `${timeLabel(start)}, for the whole day` : `${timeLabel(start)} – ${timeLabel(endTime(start, hours))}`;

/** Country codes for the phone number of a booking: the region first, then the rest by name */
export const COUNTRY_CODES: [code: string, country: string][] = [
  ["+971", "UAE"],
  ["+966", "Saudi Arabia"],
  ["+974", "Qatar"],
  ["+968", "Oman"],
  ["+965", "Kuwait"],
  ["+973", "Bahrain"],
  ["+91", "India"],
  ["+92", "Pakistan"],
  ["+44", "United Kingdom"],
  ["+1", "USA / Canada"],
  ["+61", "Australia"],
  ["+880", "Bangladesh"],
  ["+86", "China"],
  ["+20", "Egypt"],
  ["+33", "France"],
  ["+49", "Germany"],
  ["+62", "Indonesia"],
  ["+98", "Iran"],
  ["+964", "Iraq"],
  ["+39", "Italy"],
  ["+81", "Japan"],
  ["+962", "Jordan"],
  ["+254", "Kenya"],
  ["+961", "Lebanon"],
  ["+60", "Malaysia"],
  ["+212", "Morocco"],
  ["+977", "Nepal"],
  ["+31", "Netherlands"],
  ["+234", "Nigeria"],
  ["+63", "Philippines"],
  ["+7", "Russia / Kazakhstan"],
  ["+65", "Singapore"],
  ["+27", "South Africa"],
  ["+82", "South Korea"],
  ["+34", "Spain"],
  ["+94", "Sri Lanka"],
  ["+41", "Switzerland"],
  ["+66", "Thailand"],
  ["+90", "Türkiye"],
  ["+380", "Ukraine"],
];

export type BookingText = {
  ref: string;
  serviceTitle: string;
  yacht: string;
  name: string;
  email: string;
  phone: string;
  /** 2026-11-25 */
  date: string;
  time: string;
  hours: number;
  guests: number;
  message: string;
};

/** The message the customer sends on WhatsApp */
export const bookingMessage = (business: string, b: BookingText) =>
  [
    `Hello ${business}, I would like to book:`,
    "",
    `Booking: ${b.ref}`,
    `Service: ${b.serviceTitle}`,
    ...(b.yacht ? [`Yacht: ${b.yacht}`] : []),
    `Date: ${dayLabel(b.date)}, ${timeLabel(b.time)}`,
    `Duration: ${hoursLabel(b.hours)}`,
    `Guests: ${b.guests}`,
    "",
    `Name: ${b.name}`,
    `Phone: ${b.phone}`,
    ...(b.email ? [`Email: ${b.email}`] : []),
    ...(b.message ? [`Message: ${b.message}`] : []),
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/**
 * What a booking costs to make, to move and to call off, in the words the website says them in. They are written
 * here once and shown wherever a trip is booked or changed, so the page, the chat and the orders list cannot drift
 * apart on what was agreed.
 */
export const TERMS = {
  advance: "35% of the total is paid in advance to confirm your booking.",
  change: "Changing the day or the time after that costs 50% of the total.",
  refund: "Cancelled bookings are not refunded.",
} as const;

/** The three of them in order, for a short note under a booking form */
export const TERMS_LIST = [TERMS.advance, TERMS.change, TERMS.refund];
