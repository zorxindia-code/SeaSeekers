import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { CategoryRow } from "@/lib/categories";
import { db } from "./db";
import { log } from "./log";
import { STUDIO_TAG } from "./refresh";
import { RETRY, SITE_TAG, UNTIL_CHANGED } from "./site";

// Services as the website shows them (table Category). See src/lib/categories.ts.

export const CATEGORY_ROW = { id: true, slug: true, title: true, photo: true, price: true, about: true, sortOrder: true } as const;
const ORDER = [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }];

/** Every service, for the admin panel */
export async function listCategories(): Promise<CategoryRow[]> {
  "use cache";
  cacheTag(STUDIO_TAG); // every change goes through the panel, which drops it
  cacheLife(UNTIL_CHANGED);
  return db.category.findMany({ orderBy: ORDER, select: CATEGORY_ROW });
}

/** The services for the website, kept until one changes (refreshSite); none while the database cannot be read */
export async function publishedCategories(): Promise<CategoryRow[]> {
  "use cache";
  cacheTag(SITE_TAG);
  try {
    const rows = await db.category.findMany({ orderBy: ORDER, select: CATEGORY_ROW });
    cacheLife(UNTIL_CHANGED);
    return rows;
  } catch (error) {
    log.warn({ err: error }, "services not readable: showing none");
    cacheLife(RETRY);
    return [];
  }
}

export const getCategory = async (slug: string) => (await publishedCategories()).find((c) => c.slug === slug);

export async function nextCategoryOrder() {
  const last = await db.category.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  return (last?.sortOrder ?? -1) + 1;
}
