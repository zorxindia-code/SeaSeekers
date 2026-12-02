// Moves every picture the database knows (the Media table) to Cloudinary, and writes their Cloudinary addresses in
// the database instead of /site/… and /media/…, wherever they are used (sections, drafts, boats, posts, history).
//
//   node scripts/move-images-to-cloudinary.mjs           shows what it would do, changes nothing
//   node scripts/move-images-to-cloudinary.mjs --write   uploads, then changes the database (one transaction)
//
// Reads DATABASE_URL (or DATABASE_URL_UNPOOLED), CLOUDINARY_URL and UPLOAD_DIR from .env. Before any change it saves the
// rows it may touch in backups/. A picture already in Cloudinary under its name is kept as it is, so it can run again.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";

if (existsSync(".env")) process.loadEnvFile(".env");
const write = process.argv.includes("--write");

const cloudUrl = new URL(process.env.CLOUDINARY_URL ?? "cloudinary://none");
const cloud = { name: cloudUrl.hostname, key: decodeURIComponent(cloudUrl.username), secret: decodeURIComponent(cloudUrl.password) };
if (cloudUrl.protocol !== "cloudinary:" || !cloud.key || !cloud.secret) throw new Error("Set CLOUDINARY_URL=cloudinary://<key>:<secret>@<account> in .env");

/** a picture's own address in the text: not part of a longer one (a Cloudinary address ends in /site/… as well) */
const LOCAL = /(?<![\w./-])\/(site|media)\/([a-z0-9-]+)\.webp/g;

async function upload(file, publicId) {
  const params = { overwrite: "false", public_id: publicId, timestamp: String(Math.floor(Date.now() / 1000)) };
  const text = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&");
  const form = new FormData();
  for (const [k, v] of Object.entries(params)) form.set(k, v);
  form.set("api_key", cloud.key);
  form.set("signature", createHash("sha1").update(text + cloud.secret).digest("hex"));
  form.set("file", new Blob([readFileSync(file)], { type: "image/webp" }), path.basename(file));
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud.name}/image/upload`, { method: "POST", body: form });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${publicId}: ${body.error?.message ?? response.status}`);
  return body.secure_url;
}

const db = new pg.Client({
  connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL,
  ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL ?? "") ? false : { rejectUnauthorized: true },
  connectionTimeoutMillis: 60_000,
});
await db.connect();
const q = (s) => `"${s.replace(/"/g, '""')}"`;

// the tables and text columns a picture's address can be in, with the key of each row
const TABLES = ["Media", "Entry", "Boat", "Post", "Publish", "Amenity"];
const columns = {};
for (const t of TABLES) {
  const cols = (await db.query("select column_name, udt_name from information_schema.columns where table_schema = 'public' and table_name = $1", [t])).rows;
  const key = (await db.query(`select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
    where i.indrelid = $1::regclass and i.indisprimary`, [q(t)])).rows.map((r) => r.attname);
  if (cols.length) columns[t] = { key, text: cols.filter((c) => ["json", "jsonb", "text", "varchar", "_text"].includes(c.udt_name)) };
}

// 1. a backup of everything that may change
const backup = {};
for (const t of Object.keys(columns)) backup[t] = (await db.query(`select * from ${q(t)}`)).rows;
mkdirSync("backups", { recursive: true });
const backupFile = path.join("backups", `before-cloudinary-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
writeFileSync(backupFile, JSON.stringify(backup, null, 1));
console.log(`backup: ${backupFile}`);

// 2. the pictures, to Cloudinary
const uploadDir = path.resolve(process.env.UPLOAD_DIR || "uploads");
const moved = new Map(); // /site/x.webp → https://res.cloudinary.com/…
const media = backup.Media.filter((m) => m.path.startsWith("/"));
for (const m of media) {
  const [, place, name] = /^\/(site|media)\/([a-z0-9-]+)\.webp$/.exec(m.path) ?? [];
  if (!place) throw new Error(`unexpected address ${m.path}`);
  const file = place === "site" ? path.join("public", "site", `${name}.webp`) : path.join(uploadDir, `${name}.webp`);
  if (!existsSync(file)) throw new Error(`missing file ${file} for ${m.path}: stopped, nothing changed`);
  moved.set(m.path, write ? await upload(file, `seaseekers/${place}/${name}`) : `(cloudinary)/seaseekers/${place}/${name}.webp`);
  process.stdout.write(".");
}
console.log(`\n${moved.size} pictures ${write ? "in Cloudinary" : "would be uploaded"}`);

// 3. their addresses in the database
const replace = (s) => s.replace(LOCAL, (whole) => moved.get(whole) ?? whole);
const unknown = new Set();
await db.query("begin");
let changed = 0;
for (const [t, { key, text }] of Object.entries(columns)) {
  for (const row of backup[t]) {
    const set = {};
    for (const { column_name: c, udt_name: type } of text) {
      const v = row[c];
      if (v === null || v === undefined) continue;
      const before = type === "json" || type === "jsonb" ? JSON.stringify(v) : type === "_text" ? JSON.stringify(v) : v;
      for (const m of before.matchAll(LOCAL)) if (!moved.has(m[0])) unknown.add(m[0]);
      const after = replace(before);
      if (after !== before) set[c] = type === "_text" ? JSON.parse(after) : after;
    }
    const names = Object.keys(set);
    if (!names.length) continue;
    changed++;
    const values = [...names.map((c) => set[c]), ...key.map((k) => row[k])];
    await db.query(
      `update ${q(t)} set ${names.map((c, i) => `${q(c)} = $${i + 1}`).join(", ")} where ${key.map((k, i) => `${q(k)} = $${names.length + i + 1}`).join(" and ")}`,
      values,
    );
  }
}
if (unknown.size) console.log("addresses with no picture in Media (left as they are):", [...unknown]);
if (write) {
  await db.query("commit");
  console.log(`${changed} rows now use the Cloudinary addresses`);
} else {
  await db.query("rollback");
  console.log(`${changed} rows would change. Nothing was changed: run again with --write`);
}
await db.end();
