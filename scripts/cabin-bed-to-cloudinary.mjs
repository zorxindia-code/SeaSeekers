// Puts public/site/cabin-bed.webp in Cloudinary and points the published About and On board sections at it.
//   node scripts/cabin-bed-to-cloudinary.mjs           shows what it would do, changes nothing
//   node scripts/cabin-bed-to-cloudinary.mjs --write   uploads, saves a backup, then changes the database
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import sharp from "sharp";

if (existsSync(".env")) process.loadEnvFile(".env");
const write = process.argv.includes("--write");

const FILE = "public/site/cabin-bed.webp";
const PUBLIC_ID = "seaseekers/site/cabin-bed";
const ALT = "The forward cabin, its double bed made up in deep orange";
// the picture each section shows, and the field it sits in
const SLOTS = [
  { key: "home.about", field: "portrait" },
  { key: "home.onboard", field: "cabin" },
  { key: "home.onboard", field: "salon" },
];

const cloudUrl = new URL(process.env.CLOUDINARY_URL ?? "cloudinary://none");
const cloud = { name: cloudUrl.hostname, key: decodeURIComponent(cloudUrl.username), secret: decodeURIComponent(cloudUrl.password) };
if (cloudUrl.protocol !== "cloudinary:" || !cloud.key || !cloud.secret) throw new Error("Set CLOUDINARY_URL in .env");

async function upload() {
  const params = { overwrite: "true", invalidate: "true", public_id: PUBLIC_ID, timestamp: String(Math.floor(Date.now() / 1000)) };
  const text = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&");
  const form = new FormData();
  for (const [k, v] of Object.entries(params)) form.set(k, v);
  form.set("api_key", cloud.key);
  form.set("signature", createHash("sha1").update(text + cloud.secret).digest("hex"));
  form.set("file", new Blob([readFileSync(FILE)], { type: "image/webp" }), path.basename(FILE));
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud.name}/image/upload`, { method: "POST", body: form });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${PUBLIC_ID}: ${body.error?.message ?? response.status}`);
  return body.secure_url;
}

const { width, height } = await sharp(FILE).metadata();
const size = statSync(FILE).size;
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 60_000 });
await db.connect();

const before = (await db.query(`select key, published from "Entry" where key = any($1)`, [SLOTS.map((s) => s.key)])).rows;
for (const { key, field } of SLOTS) {
  const row = before.find((r) => r.key === key);
  console.log(`${key}.${field}: ${row?.published?.[field] ?? "(no row)"}`);
}
if (!write) {
  console.log(`\nWould upload ${FILE} (${width}×${height}, ${size} bytes) as ${PUBLIC_ID} and point both at it. Run again with --write.`);
  await db.end();
  process.exit(0);
}

const url = await upload();
console.log(`uploaded: ${url}`);

mkdirSync("backups", { recursive: true });
const backupFile = path.join("backups", `before-cabin-bed-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
writeFileSync(backupFile, JSON.stringify({ entries: before, media: (await db.query(`select * from "Media"`)).rows }, null, 2));
console.log(`backup: ${backupFile}`);

await db.query("begin");
try {
  for (const { key, field } of SLOTS) {
    await db.query(`update "Entry" set published = jsonb_set(published, $2, to_jsonb($3::text)), "publishedAt" = now(), "updatedAt" = now() where key = $1 and published is not null`, [key, `{${field}}`, url]);
  }
  // the alt text, by the Cloudinary address and by the /site/… one the code itself uses
  for (const p of [url, "/site/cabin-bed.webp"]) {
    await db.query(
      `insert into "Media" (id, path, name, alt, decorative, uploaded, width, height, size, "createdAt")
       values (gen_random_uuid(), $1, $2, $3, false, false, $4, $5, $6, now())
       on conflict (path) do update set alt = excluded.alt, width = excluded.width, height = excluded.height, size = excluded.size`,
      [p, "cabin-bed.webp", ALT, width, height, size],
    );
  }
  await db.query("commit");
} catch (error) {
  await db.query("rollback");
  throw error;
}

const after = (await db.query(`select key, published from "Entry" where key = any($1)`, [SLOTS.map((s) => s.key)])).rows;
for (const { key, field } of SLOTS) console.log(`${key}.${field} → ${after.find((r) => r.key === key)?.published?.[field]}`);
await db.end();
