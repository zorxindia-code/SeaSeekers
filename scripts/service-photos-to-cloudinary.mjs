// Gives each service the picture named after it in public/images. Every picture is written again as lossless WebP —
// the same pixels as the file we were given, nothing thrown away — kept in Cloudinary under seaseekers/site/svc-<slug>,
// with a copy in public/site. The database then points at the Cloudinary address: the Category row of the service, and
// a Media row carrying its alt text, which is what the website reads for the alt attribute.
//
//   node scripts/service-photos-to-cloudinary.mjs           shows what it would do, changes nothing
//   node scripts/service-photos-to-cloudinary.mjs --write   uploads, then writes the database (one transaction)
//
// Reads DATABASE_URL (or DATABASE_URL_UNPOOLED) and CLOUDINARY_URL from .env. Before any change it saves the Category
// and Media rows in backups/. A picture of that name already in Cloudinary is written over (overwrite), so running this
// again replaces it and nothing older is left behind.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import sharp from "sharp";

if (existsSync(".env")) process.loadEnvFile(".env");
const write = process.argv.includes("--write");

/**
 * The picture each service gets, and what it shows. The file is the one in public/images; the name in Cloudinary is
 * svc-<slug>, which no picture of the site uses, so nothing that is already there is written over.
 * Services left out (sailing, yacht-club) keep the picture they have.
 */
const PICTURES = [
  { slug: "yacht-rental", file: "Yatch Rental.png", alt: "A white Sea Seakers motor yacht under way on a calm blue sea" },
  { slug: "diving", file: "Diving.png", alt: "A scuba diver swimming over a coral reef in clear blue water" },
  { slug: "tour", file: "Tour.png", alt: "Friends raising their drinks on a yacht deck, the Dubai skyline behind them" },
  { slug: "fishing", file: "fishing.png", alt: "Guests reeling in a fish from the Sea Seakers fishing boat at sea" },
  { slug: "party-celebration", file: "Party And Celibration.png", alt: "Friends clapping around a birthday cake on a yacht deck, the Dubai skyline behind them" },
  { slug: "pre-wedding-shoot", file: "PreWedding shoot.png", alt: "A man proposing on one knee on a yacht deck at sunset, the Dubai skyline behind them" },
  { slug: "honeymoon", file: "Honymoon.png", alt: "A couple toasting with champagne on the deck of a yacht at sea" },
  { slug: "professional-photographer", file: "Professional Photgrapher.png", alt: "A photographer taking pictures on a yacht deck, the Dubai skyline behind him" },
  { slug: "jet-ski", file: "Jet Ski.png", alt: "A rider turning a jet ski through the spray on the open sea" },
];

const FROM = "public/images";
const KEEP = path.join("public", "site");

/**
 * The widths the website asks Cloudinary for (src/lib/cloudinaryLoader.ts, with Next.js's own list of sizes). Cloudinary
 * makes a size the first time it is asked for, which from a lossless original takes seconds; asking for them here means
 * the first visitor does not wait. c_limit stops at the width of the original, so anything wider is the same picture.
 */
const WIDTHS = [256, 384, 640, 750, 828, 1080, 1200, 1920];

const cloudUrl = new URL(process.env.CLOUDINARY_URL ?? "cloudinary://none");
const cloud = { name: cloudUrl.hostname, key: decodeURIComponent(cloudUrl.username), secret: decodeURIComponent(cloudUrl.password) };
if (cloudUrl.protocol !== "cloudinary:" || !cloud.key || !cloud.secret) throw new Error("Set CLOUDINARY_URL=cloudinary://<key>:<secret>@<account> in .env");

async function upload(data, publicId) {
  // overwrite + invalidate: the picture of that name is replaced, and the old one drops out of the CDN
  const params = { invalidate: "true", overwrite: "true", public_id: publicId, timestamp: String(Math.floor(Date.now() / 1000)) };
  const text = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&");
  const form = new FormData();
  for (const [k, v] of Object.entries(params)) form.set(k, v);
  form.set("api_key", cloud.key);
  form.set("signature", createHash("sha1").update(text + cloud.secret).digest("hex"));
  form.set("file", new Blob([new Uint8Array(data)], { type: "image/webp" }), `${path.basename(publicId)}.webp`);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud.name}/image/upload`, { method: "POST", body: form });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${publicId}: ${body.error?.message ?? response.status}`);
  return { path: String(body.secure_url), width: Number(body.width), height: Number(body.height), size: Number(body.bytes) };
}

const db = new pg.Client({
  connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL,
  ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL ?? "") ? false : { rejectUnauthorized: true },
  connectionTimeoutMillis: 60_000,
});
await db.connect();

// 1. the services, and a backup of everything that may change
const services = (await db.query('select id, slug, title, photo from "Category"')).rows;
const missing = PICTURES.filter((p) => !services.some((s) => s.slug === p.slug));
if (missing.length) throw new Error(`no service with the slug ${missing.map((m) => m.slug).join(", ")}: stopped, nothing changed`);
const untouched = services.filter((s) => !PICTURES.some((p) => p.slug === s.slug));
if (untouched.length) console.log(`no picture for ${untouched.map((s) => s.title).join(", ")}: keeping what they have`);

const backup = {
  Category: services,
  Media: (await db.query('select * from "Media"')).rows,
};
mkdirSync("backups", { recursive: true });
const backupFile = path.join("backups", `before-service-photos-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
writeFileSync(backupFile, JSON.stringify(backup, null, 1));
console.log(`backup: ${backupFile}`);

// 2. each picture as WebP, into public/site and Cloudinary
mkdirSync(KEEP, { recursive: true });
const done = [];
for (const picture of PICTURES) {
  const from = path.join(FROM, picture.file);
  if (!existsSync(from)) throw new Error(`missing file ${from}: stopped, nothing changed`);
  const name = `svc-${picture.slug}`;
  // lossless, at the size we were given: every pixel of the original, in a format the browsers read
  const { data, info } = await sharp(from, { limitInputPixels: 60_000_000 })
    .rotate()
    .webp({ lossless: true, effort: 6 })
    .toBuffer({ resolveWithObject: true });
  writeFileSync(path.join(KEEP, `${name}.webp`), data);
  const stored = write
    ? await upload(data, `seaseekers/site/${name}`)
    : { path: `(cloudinary)/seaseekers/site/${name}.webp`, width: info.width, height: info.height, size: info.size };
  done.push({ ...picture, ...stored, name: picture.file });
  console.log(`${picture.slug.padEnd(26)} ${picture.file.padEnd(30)} ${(stored.size / 1024).toFixed(0)} KB  ${stored.path}`);
}

// 3. every size the website will ask for, made now rather than by the first visitor
if (write) {
  const sizes = done.flatMap((p) => WIDTHS.map((w) => ({ p, w })));
  let made = 0;
  for (let i = 0; i < sizes.length; i += 4) {
    await Promise.all(
      sizes.slice(i, i + 4).map(async ({ p, w }) => {
        const at = p.path.indexOf("/image/upload/") + "/image/upload/".length;
        const url = `${p.path.slice(0, at)}c_limit,f_auto,q_100,w_${w}/${p.path.slice(at)}`;
        const r = await fetch(url, { headers: { accept: "image/avif,image/webp,*/*" }, signal: AbortSignal.timeout(120_000) });
        if (!r.ok) throw new Error(`${p.slug} at ${w}px: Cloudinary answered ${r.status}`);
        await r.arrayBuffer();
        made++;
      }),
    );
    process.stdout.write(".");
  }
  console.log(`\n${made} sizes ready in Cloudinary`);
}

// 4. the addresses in the database: the Media row carries the alt, the Category row the picture
await db.query("begin");
for (const p of done) {
  await db.query(
    `insert into "Media" (id, path, name, alt, width, height, size, uploaded)
       values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, false)
     on conflict (path) do update set name = excluded.name, alt = excluded.alt,
       width = excluded.width, height = excluded.height, size = excluded.size`,
    [p.path, p.name, p.alt, p.width, p.height, p.size],
  );
  await db.query('update "Category" set photo = $1, "updatedAt" = now() where slug = $2', [p.path, p.slug]);
}
if (write) {
  await db.query("commit");
  console.log(`\n${done.length} services now show their own picture. Press Publish in the studio so the website reads them again.`);
} else {
  await db.query("rollback");
  console.log(`\n${done.length} services would change. Nothing was changed: run again with --write`);
}
await db.end();
