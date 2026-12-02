import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { BoatRow, PublicBoat } from "@/lib/boats";
import { yachtsFor, type Service } from "@/lib/services";
import { ApiError } from "./api";
import { db } from "./db";
import { STUDIO_TAG } from "./refresh";
import { RETRY, SITE_TAG, UNTIL_CHANGED, type Site } from "./site";

// A boat is under a service by its id (a foreign key: Boat.serviceId → Service.id). The service's address (slug) is
// looked up through the relation, and the rows handed out keep the `serviceSlug` the panel and the site use.

export const ROW = {
  id: true,
  name: true,
  description: true,
  photo: true,
  photos: true,
  length: true,
  capacity: true,
  pricePerHour: true,
  status: true,
  sortOrder: true,
  service: { select: { slug: true } },
} as const;

const ORDER = [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }];

/** A boat as the panel and the site get it */
export function asRow({ service, ...boat }: { service: { slug: string } | null } & Omit<BoatRow, "serviceSlug">): BoatRow {
  return { ...boat, serviceSlug: service?.slug ?? "" }; // "": its service was deleted
}

/** Every boat, for the admin panel and the studio; one service only when `service` is given */
export async function listBoats(service?: string): Promise<BoatRow[]> {
  "use cache";
  cacheTag(STUDIO_TAG); // every change to a boat goes through the panel, which drops it
  cacheLife(UNTIL_CHANGED);
  const rows = await db.boat.findMany({
    where: service ? { service: { slug: service } } : undefined,
    orderBy: [{ service: { slug: "asc" } }, ...ORDER],
    select: ROW,
  });
  return rows.map(asRow);
}

/** How many boats there are of each status, for the admin's overview */
export async function countBoats() {
  "use cache";
  cacheTag(STUDIO_TAG);
  cacheLife(UNTIL_CHANGED);
  return db.boat.groupBy({ by: ["status"], _count: { _all: true } });
}

/** What a visitor sees of a boat. One saved before boats had several photos: its one photo. */
const toPublic = ({ id, name, description, photo, photos, length, capacity, pricePerHour }: BoatRow): PublicBoat => ({
  id,
  name,
  description,
  photo,
  photos: photos.length ? photos : photo ? [photo] : [],
  length,
  capacity,
  pricePerHour,
});

/** The boats of a service that visitors may see and book. Kept with the pages until a boat changes (refreshSite). */
export async function availableBoats(service: string): Promise<PublicBoat[]> {
  "use cache";
  cacheTag(SITE_TAG);
  try {
    const rows = await db.boat.findMany({ where: { service: { slug: service }, status: "AVAILABLE" }, orderBy: ORDER, select: ROW });
    cacheLife(UNTIL_CHANGED);
    return rows.map((r) => toPublic(asRow(r)));
  } catch {
    cacheLife(RETRY); // without a database: no boats, and look again soon
    return [];
  }
}

/** The next free place at the end of a service's list */
export async function nextOrder(service: string) {
  const last = await db.boat.findFirst({ where: { service: { slug: service } }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  return (last?.sortOrder ?? -1) + 1;
}

/** Who may add, change and delete boats */
export const EDITORS = { roles: ["ADMIN" as const, "SEO" as const] };

/** The id of the service with this address: a boat is always under one. Refused when there is none. */
export async function serviceIdOf(slug: string) {
  const service = await db.service.findUnique({ where: { slug }, select: { id: true } });
  if (!service) throw new ApiError(422, "Some fields need another look", { serviceSlug: "Choose a service" });
  return service.id;
}

/** The names a booking may choose from: the available boats of the service, else its yachts as before */
export async function bookableNames(service: Service, site: Site) {
  const boats = await availableBoats(service.slug);
  return boats.length ? boats.map((b) => b.name) : yachtsFor(service, site).map((y) => y.title);
}
