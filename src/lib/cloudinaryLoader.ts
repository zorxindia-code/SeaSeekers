import type { ImageLoaderProps } from "next/image";

/**
 * Lets Cloudinary size a picture it already keeps, instead of Next.js reading it back and writing it again.
 *
 * Next.js would fetch the whole original (the service pictures are lossless, 1–2 MB), decode it and encode it again for
 * every size a browser asks for; at a high quality that takes longer than the seven seconds its optimiser waits, and the
 * browser is left with a broken picture. Cloudinary does the same work next to the file, from the lossless original, and
 * serves it from its own CDN — so a picture is encoded once, not twice, and nothing is lost in between.
 *
 * c_limit never makes a picture larger than the original, f_auto gives each browser the format it reads best (AVIF,
 * WebP), and the quality is the one the <Image> asks for. Anything that is not in Cloudinary is left to Next.js.
 */
const UPLOAD = "/image/upload/";

export default function cloudinaryLoader({ src, width, quality }: ImageLoaderProps) {
  const at = src.indexOf(UPLOAD);
  if (!src.startsWith("https://res.cloudinary.com/") || at < 0)
    return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=${quality ?? 75}`;
  const steps = `c_limit,f_auto,q_${quality ?? 75},w_${width}`;
  return `${src.slice(0, at)}${UPLOAD}${steps}/${src.slice(at + UPLOAD.length)}`;
}
