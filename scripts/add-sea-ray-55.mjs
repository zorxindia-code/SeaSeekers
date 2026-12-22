// Adds the Sea Ray 55 ft yacht: its photo to Cloudinary, the yacht itself to the Service table.
//   node scripts/add-sea-ray-55.mjs           shows what it would do, changes nothing
//   node scripts/add-sea-ray-55.mjs --write   uploads, saves a backup, then writes the row
//
// The photo goes up as it is, byte for byte: it is already a WebP, and encoding it again would only lose more of it.
// Afterwards every width the website asks for is made once here, so the first visitor does not wait for Cloudinary.
// Press Publish in the studio when this has run: the website keeps what it read until then.
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import sharp from "sharp";

if (existsSync(".env")) process.loadEnvFile(".env");
const write = process.argv.includes("--write");

const FILE = "public/site/y55-main.webp";
const PUBLIC_ID = "seaseekers/site/y55-main";
const ALT = "The 55 ft Sea Ray yacht alongside in Dubai Marina, the skyline behind it";
const SLUG = "sea-ray-55";

/** the widths the website asks Cloudinary for (src/lib/cloudinaryLoader.ts, with Next.js's own list of sizes) */
const WIDTHS = [256, 384, 640, 750, 828, 1080, 1200, 1920];

// what it is on board: the amenities it picks, by title
const WANTS = ["Soft Drinks & Water", "BBQ Grill", "Music System", "Captain & Crew", "Life Jackets & Safety"];

const yacht = {
  title: "Sea Ray 55 ft",
  summary: "An American-built Sea Ray 55 ft for up to 18 guests, with a captain, two crew, a barbecue and music on board.",
  body: [
    "A 55 ft Sea Ray, built in America, for up to 18 guests. A captain and two crew are on board for every trip, and the yacht comes with a barbecue machine, a music system and unlimited soft drinks, water and ice.",
    "Trips run from one to four hours, from the Marina water canal and JBR Beach out to the Palm Jumeirah, the Burj Al Arab and Ain Dubai. A full day on board is 8,000 AED.",
  ],
  points: [
    "Unlimited soft drinks and water",
    "Barbecue machine on board",
    "Music system",
    "Towels, tissues and cutlery",
    "Ice cubes",
    "Jet ski, one hour — 500 AED",
    "Floral decorations — 400 AED",
    "Inside balloon decorations and cake — 150 AED",
  ],
  price: "400",
  priceUnit: "hour",
  fullDayPrice: "8000",
  guests: "18",
  crew: "2",
  routes: [
    { title: "1 hour trip", stops: ["Inside Marina water canal", "JBR Beach", "Ain Dubai"] },
    { title: "2 hour trip", stops: ["Inside the Palm Jumeirah", "Five Beach", "Barasti Beach", "Sheikh Island", "Burj Al Arab"] },
    { title: "2 hour trip", stops: ["Atlantis The Palm", "Atlantis The Royal", "JBR Beach", "Ain Dubai"] },
    { title: "3 hour trip", stops: ["Atlantis The Palm", "Atlantis The Royal", "Long view of the Burj Al Arab", "Sheikh Island", "Five Beach", "Barasti Beach", "JBR Beach", "Ain Dubai"] },
    { title: "4 hour trip", stops: ["Atlantis The Palm", "Atlantis The Royal", "Long view of the Burj Al Arab", "Sheikh Island", "Five Beach", "Barasti Beach", "JBR Beach", "Ain Dubai", "Inside Marina water canal"] },
  ],
  safety: ["Life jackets for everyone on board, children included", "Life rings", "A life raft for everyone on board"],
};

const cloudUrl = new URL(process.env.CLOUDINARY_URL ?? "cloudinary://none");
const cloud = { name: cloudUrl.hostname, key: decodeURIComponent(cloudUrl.username), secret: decodeURIComponent(cloudUrl.password) };
if (cloudUrl.protocol !== "cloudinary:" || !cloud.key || !cloud.secret) throw new Error("Set CLOUDINARY_URL in .env");

async function upload() {
  // overwrite + invalidate: a picture of that name is replaced, and the old one drops out of the CDN
  const params = { invalidate: "true", overwrite: "true", public_id: PUBLIC_ID, timestamp: String(Math.floor(Date.now() / 1000)) };
  const text = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&");
  const form = new FormData();
  for (const [k, v] of Object.entries(params)) form.set(k, v);
  form.set("api_key", cloud.key);
  form.set("signature", createHash("sha1").update(text + cloud.secret).digest("hex"));
  form.set("file", new Blob([readFileSync(FILE)], { type: "image/webp" }), path.basename(FILE));
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud.name}/image/upload`, { method: "POST", body: form });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${PUBLIC_ID}: ${body.error?.message ?? response.status}`);
  return String(body.secure_url);
}

/** ask Cloudinary for every width once, so it has them ready before anybody visits */
async function warm(url) {
  const at = url.indexOf("/image/upload/") + "/image/upload/".length;
  let made = 0;
  for (const w of WIDTHS) {
    const sized = `${url.slice(0, at)}c_limit,f_auto,q_100,w_${w}/${url.slice(at)}`;
    const r = await fetch(sized, { headers: { accept: "image/avif,image/webp,*/*" }, signal: AbortSignal.timeout(120_000) });
    if (!r.ok) throw new Error(`width ${w}: ${r.status}`);
    await r.arrayBuffer();
    made += 1;
    process.stdout.write(".");
  }
  console.log(` ${made} sizes ready in Cloudinary`);
}

const { width, height } = await sharp(FILE).metadata();
const size = statSync(FILE).size;
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 60_000 });
await db.connect();

const taken = (await db.query(`select id, "sortOrder" from "Service" where slug = $1`, [SLUG])).rows;
const amenities = (await db.query(`select id, title from "Amenity" where title = any($1)`, [WANTS])).rows;
const missing = WANTS.filter((t) => !amenities.some((a) => a.title === t));
const last = (await db.query(`select coalesce(max("sortOrder"), -1) as n from "Service"`)).rows[0].n;
const order = taken.length ? taken[0].sortOrder : last + 1;

console.log(`${SLUG}: ${taken.length ? "already there, it would be updated" : "new"}`);
console.log(`inclusions found: ${amenities.map((a) => a.title).join(", ") || "none"}${missing.length ? `; NOT FOUND: ${missing.join(", ")}` : ""}`);
if (!write) {
  console.log(`\nWould upload ${FILE} (${width}×${height}, ${size} bytes) as ${PUBLIC_ID}, then add "${yacht.title}" at position ${order}. Run again with --write.`);
  await db.end();
  process.exit(0);
}

const url = await upload();
console.log(`uploaded: ${url}`);
await warm(url);

mkdirSync("backups", { recursive: true });
const backupFile = path.join("backups", `before-sea-ray-55-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
writeFileSync(backupFile, JSON.stringify({
  services: (await db.query(`select * from "Service"`)).rows,
  links: (await db.query(`select * from "ServiceAmenity"`)).rows,
  media: (await db.query(`select * from "Media" where path like '%y55-main%'`)).rows,
}, null, 2));
console.log(`backup: ${backupFile}`);

await db.query("begin");
try {
  const id = taken.length ? taken[0].id : randomUUID();
  await db.query(
    `insert into "Service" (id, slug, title, summary, body, points, photos, price, "priceUnit", "fullDayPrice", guests, crew, routes, safety, "sortOrder", "updatedBy", "createdAt", "updatedAt")
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16, now(), now())
     on conflict (slug) do update set
       title = excluded.title, summary = excluded.summary, body = excluded.body, points = excluded.points,
       photos = excluded.photos, price = excluded.price, "priceUnit" = excluded."priceUnit",
       "fullDayPrice" = excluded."fullDayPrice", guests = excluded.guests, crew = excluded.crew,
       routes = excluded.routes, safety = excluded.safety, "updatedBy" = excluded."updatedBy", "updatedAt" = now()`,
    [id, SLUG, yacht.title, yacht.summary, yacht.body, yacht.points, [url], yacht.price, yacht.priceUnit,
      yacht.fullDayPrice, yacht.guests, yacht.crew, JSON.stringify(yacht.routes), yacht.safety, order, "script: add-sea-ray-55"],
  );
  await db.query(`delete from "ServiceAmenity" where "serviceId" = $1`, [id]);
  for (const [i, a] of amenities.entries())
    await db.query(`insert into "ServiceAmenity" ("serviceId", "amenityId", "sortOrder") values ($1, $2, $3)`, [id, a.id, i]);
  // the alt text, by the Cloudinary address and by the /site/… one
  for (const p of [url, "/site/y55-main.webp"])
    await db.query(
      `insert into "Media" (id, path, name, alt, decorative, uploaded, width, height, size, "createdAt")
       values (gen_random_uuid(), $1, $2, $3, false, false, $4, $5, $6, now())
       on conflict (path) do update set alt = excluded.alt, width = excluded.width, height = excluded.height, size = excluded.size`,
      [p, "y55-main.webp", ALT, width, height, size],
    );
  await db.query("commit");
} catch (error) {
  await db.query("rollback");
  throw error;
}

const saved = (await db.query(`select slug, title, price, "fullDayPrice", guests, crew, photos, jsonb_array_length(routes) as routes, array_length(safety, 1) as safety, "sortOrder" from "Service" where slug = $1`, [SLUG])).rows[0];
console.log("saved:", JSON.stringify(saved, null, 1));
await db.end();
