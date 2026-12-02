import "server-only";
import { Prisma, type Service } from "@/generated/prisma/client";
import { defaults, type Sections } from "@/lib/studio/defaults";
import { ApiError } from "./api";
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
 * address. A service that is left out is deleted, unless boats are still under it. Used inside a transaction.
 */
export async function replaceServices(tx: Prisma.TransactionClient, items: ServiceItem[], by: string) {
  const slugs = items.map((s) => s.slug);
  const left = await tx.service.findMany({ where: { slug: { notIn: slugs } }, select: { slug: true, _count: { select: { boats: true } } } });
  const busy = left.filter((s) => s._count.boats > 0).map((s) => s.slug);
  if (busy.length) throw new ApiError(409, `Boats are still under: ${busy.join(", ")}. Move them to another service first.`);
  await tx.service.deleteMany({ where: { slug: { notIn: slugs } } });

  const amenities = new Set((await tx.amenity.findMany({ select: { id: true } })).map((a) => a.id));
  for (const [sortOrder, s] of items.entries()) {
    const fields = {
      title: s.title,
      summary: s.summary ?? "",
      body: s.body ?? [],
      points: s.points ?? [],
      photos: s.photos ?? [],
      price: s.price ?? "",
      priceUnit: s.priceUnit ?? "hour",
      seoTitle: s.seoTitle ?? "",
      seoDescription: s.seoDescription ?? "",
      sortOrder,
      updatedBy: by,
    };
    const row = await tx.service.upsert({ where: { slug: s.slug }, create: { slug: s.slug, ...fields }, update: fields, select: { id: true } });
    await tx.serviceAmenity.deleteMany({ where: { serviceId: row.id } });
    const picked = (s.amenities ?? []).filter((id) => amenities.has(id));
    if (picked.length)
      await tx.serviceAmenity.createMany({ data: picked.map((amenityId, i) => ({ serviceId: row.id, amenityId, sortOrder: i })) });
  }
}
