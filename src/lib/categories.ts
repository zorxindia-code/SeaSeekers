// Services as the website shows them (table Category): a name, a picture and some words about them, with no booking.
// Each yacht picks the one it is under. Shared by the API, the admin panel and the website.

export type CategoryRow = { id: string; slug: string; title: string; photo: string; price: string; about: string; sortOrder: number };

/** The paragraphs of the about text: one per line, empty lines left out */
export const paragraphs = (about: string) =>
  about
    .split(/\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

/** What a service adds to a trip, as a number: 0 when it is free or not a number */
export const priceOf = (price: string | undefined) => {
  const n = Number(price);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

/** "Fishing & Cruising!" → "fishing-cruising" */
export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

/** A service a visitor can add to a trip: its name, its page and what it adds (0: free with the trip) */
export type PackageService = { title: string; slug: string; price: number };

/** An hour package as visitors see it: its services by name, address and price */
export type Package = { hours: number; services: PackageService[] };

/** What the trip itself costs: by the hour it is the price times the hours, otherwise the price as it is */
export const tripCost = (price: number, priceUnit: string, hours: number) =>
  price > 0 ? (priceUnit === "hour" ? price * hours : price) : 0;

/**
 * The services a trip length offers: the ones its hour package includes. A yacht with no packages at all offers every
 * service; one that has packages but none for this length offers none, so nobody is shown what they cannot have.
 */
/**
 * What can be added to a trip of this length: only what the admin put under that hour package for this yacht.
 * Nothing there means nothing to offer — the whole list of services is never shown in its place.
 */
export const servicesFor = (packages: Package[], hours: number) => packages.find((p) => p.hours === hours)?.services ?? [];

/** Every service a trip can have added to it, for a yacht with no hour packages of its own */
export const serviceOptions = (categories: CategoryRow[]): PackageService[] =>
  categories.map((c) => ({ title: c.title, slug: c.slug, price: priceOf(c.price) }));

/** A yacht's packages, shortest first, with the services each includes (one deleted since is left out) */
export function packagesOf(saved: { hours: string; services: string[] }[] | undefined, categories: CategoryRow[]): Package[] {
  const byId = new Map(categories.map((c) => [c.id, { title: c.title, slug: c.slug, price: priceOf(c.price) }]));
  return (saved ?? [])
    .map((p) => ({ hours: Number(p.hours), services: (p.services ?? []).flatMap((id) => byId.get(id) ?? []) }))
    .filter((p) => p.hours > 0)
    .sort((a, b) => a.hours - b.hours);
}
