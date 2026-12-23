import { hoursLabel, spanLabel } from "@/lib/booking";
import { packagesOf, serviceOptions, tripCost, type CategoryRow, type Package, type PackageService } from "@/lib/categories";
import { priceOf, servicesOf } from "@/lib/services";
import type { Site } from "@/lib/server/site";

// What the chat on the website works from. It answers out of this website's own tables — the yachts, what each one
// costs, the services the admin priced — so no part of a conversation leaves the server and nothing is guessed.
//
// Everything here is read once on the server and handed to the chat as it is: the first question is answered without
// asking the server anything, so the panel opens with no wait. Only the booking itself goes back (POST /api/bookings).

/** The lengths a yacht offers when it has no hour packages of its own; the same ones its page offers */
export const LENGTHS = [1, 2, 3, 4, 6, 24];

/** The times of day a trip can start, as the crew runs them */
export const TIMES = ["09:00", "10:00", "11:00", "12:00", "14:00", "15:00", "16:00", "17:00", "18:00", "20:00"];

/**
 * What a trip is for, asked before the name and the number. The crew reads it with the booking and brings what the
 * day needs — a cake, flowers, a photographer. The last one opens a box to write in, for anything not on the list.
 *
 * The list itself is the admin's own Services page: what the crew offers is what the chat asks about, so a new one
 * added there is offered here with nothing to change in the code. These are what it falls back on while that page is
 * empty — a website with no services yet still asks the question.
 */
export const OCCASIONS = [
  "A day out on the water",
  "Birthday party",
  "Party & celebration",
  "Anniversary",
  "Marriage proposal",
  "Pre-wedding shoot",
  "Honeymoon",
  "Photo or video shoot",
  "Corporate event",
  "Family day out",
  "Fishing trip",
  "Something else",
];
/** the one that asks for it in their own words */
export const OTHER_OCCASION = OCCASIONS[OCCASIONS.length - 1];

/** What the chat offers as the occasion: the services the admin keeps, and their own words at the end of the list */
export const occasionsOf = (data: ChatData) =>
  data.services.length ? [...data.services.map((s) => s.title), OTHER_OCCASION] : OCCASIONS;

/** A photo of a yacht as the chat shows it: where it is, and what it shows for anyone who cannot see it */
export type ChatPhoto = { src: string; alt: string };

export type ChatYacht = {
  slug: string;
  title: string;
  summary: string;
  /** its photos, shown as cards in the talk itself and opened large there */
  photos: ChatPhoto[];
  /** AED for one unit of priceUnit; 0 when no price is shown */
  price: number;
  priceUnit: string;
  /** AED for the whole day; 0 when not shown */
  fullDay: number;
  /** how many guests at most; 0 when not shown */
  guests: number;
  crew: string;
  points: string[];
  /** its hour packages with the services each includes; empty: every length, every service */
  packages: Package[];
};

export type ChatData = {
  yachts: ChatYacht[];
  /** every service, for a yacht that has no packages of its own */
  services: PackageService[];
};

/** Everything the chat shows, read from the published website and the services table */
export function chatData(site: Site, categories: CategoryRow[] = []): ChatData {
  return {
    services: serviceOptions(categories),
    yachts: servicesOf(site).map((s) => ({
      slug: s.slug,
      title: s.title,
      summary: s.summary,
      // enough to show what she is like, few enough that the talk carries them from page to page without weight
      photos: (s.photos ?? []).slice(0, 6).map((src, i) => ({ src, alt: site.alts[src] || `${s.title}, photo ${i + 1}` })),
      price: priceOf(s)?.value ?? 0,
      priceUnit: s.priceUnit,
      fullDay: Number(s.fullDayPrice) > 0 ? Number(s.fullDayPrice) : 0,
      guests: Number(s.guests) > 0 ? Number(s.guests) : 0,
      crew: s.crew ?? "",
      points: s.points ?? [],
      packages: packagesOf(s.packages, categories),
    })),
  };
}

/** The trip lengths a yacht offers: its packages' own, or the usual list when it has none */
export const lengthsOf = (y: ChatYacht) => (y.packages.length ? y.packages.map((p) => p.hours) : LENGTHS);

/** What the trip and everything added to it comes to */
export const totalOf = (y: ChatYacht, hours: number, chosen: PackageService[]) =>
  tripCost(y.price, y.priceUnit, hours) + chosen.reduce((sum, s) => sum + s.price, 0);

/**
 * What the chat worked out, written into the booking itself: the crew reads it in the admin panel and it goes out in
 * the WhatsApp message, so nobody has to ask the visitor again what they already chose here.
 */
export function chatNote(y: ChatYacht, hours: number, chosen: PackageService[], total: number, about: { time?: string; occasion?: string; note?: string } = {}) {
  const trip = tripCost(y.price, y.priceUnit, hours);
  const lines = [
    `Booked in the chat on the website.`,
    `${y.title} — ${hoursLabel(hours)}${trip > 0 ? ` — AED ${trip.toLocaleString("en-US")}` : ""}`,
  ];
  if (about.time) lines.push(`On the water: ${spanLabel(about.time, hours)}`);
  if (about.occasion) lines.push(`The occasion: ${about.occasion}`);
  if (about.note) lines.push(`They say: ${about.note}`);
  if (chosen.length)
    lines.push(`Services: ${chosen.map((s) => `${s.title}${s.price ? ` (AED ${s.price.toLocaleString("en-US")})` : " (included)"}`).join(", ")}`);
  if (total > 0) lines.push(`Total: AED ${total.toLocaleString("en-US")}`);
  return lines.join("\n");
}
