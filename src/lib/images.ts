// The pictures of the website. They are kept in Cloudinary, under the name they had on the site:
//   https://res.cloudinary.com/<account>/image/upload/v1234/seaseekers/site/y48-main.webp   (a picture of the website)
//   https://res.cloudinary.com/<account>/image/upload/v1234/seaseekers/media/<32 hex>.webp  (one uploaded in the studio)
// The older addresses still work: /site/… (in public/, which the code itself also uses) and /media/… (uploads kept on disk).
// Used in the browser as well (the studio's preview of a post), so nothing secret here: next.config passes the account.

const CLOUD = process.env.CLOUDINARY_CLOUD ?? "";

const LOCAL = String.raw`/(?:site|media)/[a-z0-9-]+\.webp`;
const IN_CLOUD = CLOUD ? String.raw`|https://res\.cloudinary\.com/${CLOUD}/image/upload/(?:v\d+/)?seaseekers/(?:site|media)/[a-z0-9-]+\.webp` : "";

/** A picture of this website, and nothing else (no other sites or Cloudinary accounts, no query strings) */
export const IMAGE_SRC = new RegExp(`^(?:${LOCAL}${IN_CLOUD})$`);

/** The same picture whatever its address: "/site/y48-main.webp" for the one in Cloudinary as well */
export const imageKey = (src: string) => /\/(?:site|media)\/[a-z0-9-]+\.webp$/.exec(src)?.[0] ?? src;
