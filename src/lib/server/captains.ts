import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { CaptainRow } from "@/lib/captains";
import { db } from "./db";
import { log } from "./log";
import { STUDIO_TAG } from "./refresh";
import { RETRY, SITE_TAG, UNTIL_CHANGED } from "./site";

export const CAPTAIN_ROW = { id: true, name: true, phone: true, sortOrder: true } as const;
const ORDER = [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }];

/** Every captain, for the admin panel */
export async function listCaptains(): Promise<CaptainRow[]> {
  "use cache";
  cacheTag(STUDIO_TAG); // every change to a captain goes through the panel, which drops it
  cacheLife(UNTIL_CHANGED);
  return db.captain.findMany({ orderBy: ORDER, select: CAPTAIN_ROW });
}

/** The names of the captains for the website (never their phone), kept until one changes (refreshSite) */
async function publishedCaptains(): Promise<Record<string, string>> {
  "use cache";
  cacheTag(SITE_TAG);
  try {
    const rows = await db.captain.findMany({ select: { id: true, name: true } });
    cacheLife(UNTIL_CHANGED);
    return Object.fromEntries(rows.map((c) => [c.id, c.name]));
  } catch (error) {
    log.warn({ err: error }, "captains not readable: showing none");
    cacheLife(RETRY);
    return {};
  }
}

/** The name of the captain a service picked; "" for none or one deleted since */
export async function captainName(id: string) {
  return id ? ((await publishedCaptains())[id] ?? "") : "";
}

export async function nextCaptainOrder() {
  const last = await db.captain.findFirst({ orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  return (last?.sortOrder ?? -1) + 1;
}
