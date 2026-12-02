import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { Prisma, type Role } from "@/generated/prisma/client";
import { defaultAlts, defaults, type SectionKey } from "@/lib/studio/defaults";
import { imageKey } from "@/lib/images";
import { allSections } from "@/lib/studio/fields";
import { db } from "./db";
import { log } from "./log";
import { hashPassword } from "./password";
import { refreshToken } from "./refresh-token";
import { seedUserSchema } from "./validate";

async function siteImages() {
  const dir = path.join(process.cwd(), "public", "site");
  // by name: a picture moved to Cloudinary is known by its /site/… address as well
  const known = new Set((await db.media.findMany({ where: { uploaded: false }, select: { path: true } })).map((m) => imageKey(m.path)));
  // on Vercel the pictures are served from its network and are not next to the server: they are listed from a computer once
  const fresh = (await readdir(dir).catch(() => [])).filter((f) => /^[a-z0-9-]+\.webp$/.test(f) && !known.has(`/site/${f}`));
  const data = await Promise.all(
    fresh.map(async (name) => {
      const file = path.join(dir, name);
      const [{ width = 0, height = 0 }, { size }] = await Promise.all([sharp(file).metadata(), stat(file)]);
      const src = `/site/${name}`;
      return { path: src, name, alt: defaultAlts[src] ?? "", decorative: name.startsWith("icon-"), width, height, size };
    }),
  );
  if (data.length) await db.media.createMany({ data, skipDuplicates: true });
}

async function firstUsers() {
  if (await db.user.count()) return;
  const seeds: { role: Role; name: string; email?: string; password?: string }[] = [
    { role: "ADMIN", name: "Admin", email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD },
    { role: "SEO", name: "SEO Specialist", email: process.env.SEED_SEO_EMAIL, password: process.env.SEED_SEO_PASSWORD },
  ];
  for (const { role, name, email, password } of seeds) {
    if (!email && !password) continue;
    const seed = seedUserSchema.safeParse({ email, password });
    if (!seed.success) {
      log.warn(`SEED_${role}_EMAIL / _PASSWORD skipped: not a valid email, or a password under 12 characters`);
      continue;
    }
    await db.user.create({ data: { role, name, email: seed.data.email, passwordHash: await hashPassword(seed.data.password) } });
  }
}

/**
 * Every section of the website is kept in the database: one that is not there yet gets its starting text, once.
 * The website then shows only what the database holds, and all of it can be changed in the studio.
 * Nothing already saved is touched; a section saved as a draft only keeps its draft, on top of the starting text.
 */
async function starterSections() {
  const rows = await db.entry.findMany({ select: { key: true, published: true } });
  const have = new Map(rows.map((r) => [r.key, r.published !== null]));
  const publishedAt = new Date();
  const value = (key: string) => defaults[key as SectionKey] as Prisma.InputJsonValue;

  const missing = allSections.filter((s) => !have.has(s.key));
  if (missing.length)
    await db.entry.createMany({ data: missing.map((s) => ({ key: s.key, published: value(s.key), updatedBy: "starting text", publishedAt })), skipDuplicates: true });

  const draftOnly = allSections.filter((s) => have.get(s.key) === false);
  for (const s of draftOnly)
    await db.entry.updateMany({ where: { key: s.key, published: { equals: Prisma.DbNull } }, data: { published: value(s.key), publishedAt } });

  if (missing.length || draftOnly.length) log.info({ added: missing.map((s) => s.key), underDrafts: draftOnly.map((s) => s.key) }, "starting text saved in the database");
}

export async function bootstrap() {
  await firstUsers();
  await starterSections();
  await siteImages();
}

/** Pages are only made again when something is published, and a server that was down then would not know */
export async function refreshOnce() {
  const url = `http://127.0.0.1:${process.env.PORT || 3000}/api/refresh`;
  await fetch(url, { method: "POST", headers: { authorization: `Bearer ${refreshToken()}` } }).catch((error) =>
    log.warn({ err: error }, "could not refresh the pages at start"),
  );
}
