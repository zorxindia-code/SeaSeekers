import "server-only";
import { Prisma, type Service } from "@/generated/prisma/client";
import { defaults, type Sections } from "@/lib/studio/defaults";
import { db } from "./db";

// The services of the website live in their own table (Service). The section "services.items" keeps only its heading
// (itemTag) in the Entry table; its list of services is read from, and written to, the table here.

export const SERVICES_KEY = "services.items" as const;

export type ServiceItem = Sections[typeof SERVICES_KEY]["items"][number];

type Row = Service & { amenities: { amenityId: string }[] };

export const toItem = (row: Row): ServiceItem => ({
  slug: row.slug,
  title: row.title,
  summary: row.summary,
  body: row.body,
  points: row.points,
  amenities: row.amenities.map((a) => a.amenityId),
  photos: row.photos,
  price: row.price,
  priceUnit: row.priceUnit,
  guests: row.guests,
  captain: row.captainId ?? "",
  crew: row.crew,
  fullDayPrice: row.fullDayPrice,
  packages: Array.isArray(row.packages) ? (row.packages as { hours: string; services?: string[] }[]).map((p) => ({ hours: String(p.hours), services: p.services ?? [] })) : [],
  routes: Array.isArray(row.routes) ? row.routes : [],
  safety: row.safety,
  offerPrice: row.offerPrice,
  offerFrom: row.offerFrom,
  offerUntil: row.offerUntil,
  seoTitle: row.seoTitle,
  seoDescription: row.seoDescription,
}) as ServiceItem;

/** The services of the website, in their order, with the amenities each one picked */
export async function readServices(): Promise<ServiceItem[]> {
  const rows = await db.service.findMany({
    orderBy: { sortOrder: "asc" },
    include: { amenities: { orderBy: { sortOrder: "asc" }, select: { amenityId: true } } },
  });
  return rows.map(toItem);
}

/** The section with its list of services in place of what is stored with the heading */
export function withItems(section: unknown, items: ServiceItem[]) {
  return { ...((section ?? defaults[SERVICES_KEY]) as object), items } as Sections[typeof SERVICES_KEY];
}

/**
 * Puts the given list in the table, in its order. A service keeps its id (its boats stay with it): it is updated by its
 * address. A service that is left out is deleted; its boats stay, under no service (the foreign key is set to NULL).
 * Used inside a transaction.
 */
export async function replaceServices(tx: Prisma.TransactionClient, items: ServiceItem[], by: string) {
  // what is there now, to write only what changed: moving one service or editing one no longer rewrites every row
  const [rows, known, crew, kinds] = await Promise.all([
    tx.service.findMany({ include: { amenities: { orderBy: { sortOrder: "asc" }, select: { amenityId: true } } } }),
    tx.amenity.findMany({ select: { id: true } }),
    tx.captain.findMany({ select: { id: true } }),
    tx.category.findMany({ select: { id: true } }),
  ]);
  const amenities = new Set(known.map((a) => a.id));
  const captains = new Set(crew.map((c) => c.id));
  const categories = new Set(kinds.map((c) => c.id));
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const slugs = new Set(items.map((s) => s.slug));
  const gone = rows.filter((r) => !slugs.has(r.slug)).map((r) => r.id);
  if (gone.length) await tx.service.deleteMany({ where: { id: { in: gone } } });

  for (const [sortOrder, s] of items.entries()) {
    const fields = {
      title: s.title,
      summary: s.summary ?? "",
      body: s.body ?? [],
      points: s.points ?? [],
      photos: s.photos ?? [],
      price: s.price ?? "",
      priceUnit: s.priceUnit ?? "hour",
      guests: s.guests ?? "",
      // a captain deleted while the form was open: none
      captainId: s.captain && captains.has(s.captain) ? s.captain : null,
      crew: s.crew ?? "",
      fullDayPrice: s.fullDayPrice ?? "",
      // the services a package includes: one deleted while the form was open is left out
      packages: (s.packages ?? []).map((p) => ({ hours: p.hours, services: (p.services ?? []).filter((id) => categories.has(id)) })),
      routes: s.routes ?? [],
      safety: s.safety ?? [],
      offerPrice: s.offerPrice ?? "",
      offerFrom: s.offerFrom ?? "",
      offerUntil: s.offerUntil ?? "",
      seoTitle: s.seoTitle ?? "",
      seoDescription: s.seoDescription ?? "",
      sortOrder,
    };
    const picked = [...new Set((s.amenities ?? []).filter((id) => amenities.has(id)))];
    const links = picked.map((amenityId, i) => ({ amenityId, sortOrder: i }));
    const row = bySlug.get(s.slug);
    if (!row) {
      await tx.service.create({ data: { slug: s.slug, ...fields, updatedBy: by, amenities: { create: links } } });
      continue;
    }
    const fieldsChanged = (Object.keys(fields) as (keyof typeof fields)[]).some((k) => JSON.stringify(fields[k]) !== JSON.stringify(row[k]));
    const amenitiesChanged = JSON.stringify(picked) !== JSON.stringify(row.amenities.map((a) => a.amenityId));
    if (!fieldsChanged && !amenitiesChanged) continue; // nothing to write for this one
    await tx.service.update({
      where: { id: row.id },
      data: { ...fields, updatedBy: by, ...(amenitiesChanged ? { amenities: { deleteMany: {}, create: links } } : {}) },
    });
  }
}
