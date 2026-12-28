import type { Sections } from "@/lib/studio/defaults";

type Business = Sections["business"];

/** Where someone sees the bookings they have made. Used by the menu and by the sign-in, which may lead back here. */
export const ORDERS = "/orders";

export const whatsapp = (b: Business) => `https://api.whatsapp.com/send/?phone=${b.whatsapp}`;

/** Prefilled WhatsApp chat, used by every "Book now" */
export const book = (b: Business, what: string) =>
  `${whatsapp(b)}&text=${encodeURIComponent(`Hello ${b.name}, I would like to book: ${what}`)}`;

const tel = (number: string) => `tel:${number.replace(/[^\d+]/g, "")}`;

export const contact = (b: Business) => [
  { label: b.mobile, href: tel(b.mobile) },
  { label: b.phone, href: tel(b.phone) },
  { label: b.email, href: `mailto:${b.email}` },
];

/**
 * Links that moved: the old address, still in saved menus and shared links → the new one. The Yachts item of the menu
 * was saved with #yachts (a section of the home page then): it opens the yachts. The Services item was saved with
 * /services: it opens the services, on the home page.
 */
const RENAMED: Record<string, string> = { "#yachts": "/yachts", "/services": "#services" };
export const movedLink = (href: string) => RENAMED[href] ?? href;

/**
 * The policies in the footer were saved with the full address of the old website. They are pages of this one now, at
 * the same names: opened directly, without a detour over a redirect. Any other link is left as it is.
 */
export const policyLink = (href: string) =>
  href.replace(/^https?:\/\/(?:www\.)?seaseakersyachts\.com\/(privacy-policy|terms-and-conditions|refund-cancellation-policy)\/?$/, "/$1");
