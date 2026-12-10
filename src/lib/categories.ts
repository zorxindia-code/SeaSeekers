// Services as the website shows them (table Category): a name, a picture and some words about them, with no booking.
// Each yacht picks the one it is under. Shared by the API, the admin panel and the website.

export type CategoryRow = { id: string; slug: string; title: string; photo: string; about: string; sortOrder: number };

/** The paragraphs of the about text: one per line, empty lines left out */
export const paragraphs = (about: string) =>
  about
    .split(/\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

/** "Fishing & Cruising!" → "fishing-cruising" */
export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

/** An hour package as visitors see it: its services by name and address */
export type Package = { hours: number; services: { title: string; slug: string }[] };

/** A yacht's packages, shortest first, with the services each includes (one deleted since is left out) */
export function packagesOf(saved: { hours: string; services: string[] }[] | undefined, categories: CategoryRow[]): Package[] {
  const byId = new Map(categories.map((c) => [c.id, { title: c.title, slug: c.slug }]));
  return (saved ?? [])
    .map((p) => ({ hours: Number(p.hours), services: (p.services ?? []).flatMap((id) => byId.get(id) ?? []) }))
    .filter((p) => p.hours > 0)
    .sort((a, b) => a.hours - b.hours);
}
