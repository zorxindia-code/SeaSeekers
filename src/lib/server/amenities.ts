import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { AmenityRow } from "@/lib/amenities";
import { db } from "./db";
import { STUDIO_TAG } from "./refresh";
import { RETRY, SITE_TAG, UNTIL_CHANGED } from "./site";
log
const ROW = { id: true, icon: true, title: true, text: true, sortOrder: true } as const;
const ORDER = [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }];

/** Every amenity, for the admin panel and the studio */
export async function listAmenities(): Promise<AmenityRow[]> {
  "use cache";
  cacheTag(STUDIO_TAG); // every change to an amenity goes through the panel, which drops it
  cacheLife(UNTIL_CHANGED);
  return db.amenity.findMany({ orderBy: ORDER, select: ROW });
}

/** Every amenity for the website, kept until one changes (refreshSite) */
async function publishedAmenities(): Promise<AmenityRow[]> {
  "use cache";
  cacheTag(SITE_TAG);
  try {
    const rows = await listAmenities();
    cacheLife(UNTIL_CHANGED);
    return rows;
  } catch {
    cacheLife(RETRY); // no table or no database: none, and look again soon
    return [];
  }
}

/** The amenities a service chose, in its order; deleted ones are left out */
export async function amenitiesOf(ids: string[]) {
  const all = new Map((await publishedAmenities()).map((a) => [a.id, a]));
  return ids.flatMap((id) => all.get(id) ?? []);
}

export async function nextAmenityOrder() {
  const last = await db.amenity.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  return (last?.sortOrder ?? -1) + 1;
}
