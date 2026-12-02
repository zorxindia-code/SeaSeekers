import "server-only";
import { createHash } from "node:crypto";

// Cloudinary, through its upload API: https://cloudinary.com/documentation/image_upload_api_reference
// The account comes from CLOUDINARY_URL=cloudinary://<key>:<secret>@<account>, which never leaves the server.

const FOLDER = "seaseekers";

function account() {
  const given = process.env.CLOUDINARY_URL ?? "";
  if (!URL.canParse(given)) return null;
  const url = new URL(given);
  if (url.protocol !== "cloudinary:" || !url.hostname || !url.username || !url.password) return null;
  return { cloud: url.hostname, key: decodeURIComponent(url.username), secret: decodeURIComponent(url.password) };
}

export const inCloudinary = () => account() !== null;

/** A signed call: the parameters in order of name, joined with &, then the secret, hashed (SHA-1) */
async function call(action: "upload" | "destroy", params: Record<string, string>, file?: Buffer) {
  const a = account();
  if (!a) throw new Error("CLOUDINARY_URL is not set");
  const signed = { ...params, timestamp: String(Math.floor(Date.now() / 1000)) };
  const text = Object.keys(signed)
    .sort()
    .map((k) => `${k}=${signed[k as keyof typeof signed]}`)
    .join("&");
  const form = new FormData();
  for (const [k, v] of Object.entries(signed)) form.set(k, v);
  form.set("api_key", a.key);
  form.set("signature", createHash("sha1").update(text + a.secret).digest("hex"));
  if (file) form.set("file", new Blob([new Uint8Array(file)], { type: "image/webp" }), "image.webp");
  const response = await fetch(`https://api.cloudinary.com/v1_1/${a.cloud}/image/${action}`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(60_000),
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string } };
  if (!response.ok) throw new Error(`Cloudinary ${action}: ${body.error?.message ?? response.status}`);
  return body;
}

/**
 * Keeps a WebP picture in Cloudinary as seaseekers/<place>/<name>. A picture of that name that is already there is
 * kept as it is (overwrite=false), so this can safely run again.
 */
export async function uploadImage(data: Buffer, place: "site" | "media", name: string) {
  const r = await call("upload", { public_id: `${FOLDER}/${place}/${name}`, overwrite: "false" }, data);
  return { path: String(r.secure_url), width: Number(r.width), height: Number(r.height), size: Number(r.bytes) };
}

/** The name of a picture in Cloudinary, from its address; null for any other address */
export const publicIdOf = (src: string) =>
  /^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/(?:v\d+\/)?(seaseekers\/(?:site|media)\/[a-z0-9-]+)\.webp$/.exec(src)?.[1] ??
  null;

export async function destroyImage(src: string) {
  const id = publicIdOf(src);
  if (id) await call("destroy", { public_id: id, invalidate: "true" });
}
