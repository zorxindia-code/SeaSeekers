import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";

// The pictures are kept in Cloudinary (src/lib/server/cloudinary.ts). Its account name is in every picture's address, so
// it is no secret: the code in the browser gets it too, to know our pictures from any others. The key stays on the server.
const cloud = (() => {
  const name = URL.canParse(process.env.CLOUDINARY_URL ?? "") ? new URL(process.env.CLOUDINARY_URL!).hostname : "";
  return /^[a-z0-9_-]+$/i.test(name) ? name : "";
})();

// What a page may load: this site only, and its pictures from Cloudinary. Scripts and styles may be inline, because the
// pages are prerendered and Next.js writes its data into them; 'unsafe-eval' and the websocket are for `next dev`.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${cloud ? " https://res.cloudinary.com" : ""}`,
  "font-src 'self'",
  `connect-src 'self'${dev ? " ws: wss:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'", // the studio shows the pages in its preview
].join("; ");

const security = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=31536000" }, // browsers ignore it over plain http
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

// These files keep their names when they are exported again, so browsers check them again after a day
const pictures = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];
// The hero film (12-40 MB) is asked for as film.bin?v=<fingerprint of its index> (ScrollFilm): a new export is a new
// address, so the browser and the CDN keep it for a year. Its small index is always checked again (a 304 when unchanged).
const forever = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];
const checked = [{ key: "Cache-Control", value: "public, max-age=0, must-revalidate" }];

const nextConfig: NextConfig = {
  // the Docker image runs the standalone server
  output: process.env.NEXT_STANDALONE ? "standalone" : undefined,
  poweredByHeader: false,
  devIndicators: false, // the badge of `next dev` lies over the page and its preview; errors are still shown
  cacheComponents: true,
  partialPrefetching: true,
  // the cache of the last build keeps the old styles after globals.css has changed (Vercel keeps it between deployments)
  experimental: { turbopackFileSystemCacheForBuild: false },
  env: { CLOUDINARY_CLOUD: cloud },
  images: {
    formats: ["image/webp"],
    // 75 is the default Next.js uses everywhere; 100 is for the service pictures, which are to go out untouched
    qualities: [75, 100],
    // nothing else goes through the image optimiser: no other sites or accounts, no API routes, no query strings
    localPatterns: [
      { pathname: "/site/**", search: "" },
      { pathname: "/media/**", search: "" },
    ],
    remotePatterns: cloud ? [{ protocol: "https", hostname: "res.cloudinary.com", pathname: `/${cloud}/image/upload/**`, search: "" }] : [],
  },
  headers: async () => [
    { source: "/:path*", headers: security },
    {
      source: "/studio/:path*", // nothing may frame the studio itself
      headers: [
        { key: "Content-Security-Policy", value: csp.replace("frame-ancestors 'self'", "frame-ancestors 'none'") },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    },
    {
      // the worker of the admin app: never kept, so a new one is picked up as soon as it is deployed
      source: "/admin-sw.js",
      headers: [
        { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
      ],
    },
    ...(dev ? [] : ["/hero/:path*", "/site/:path*"].map((source) => ({ source, headers: pictures }))),
    ...(dev
      ? []
      : ["film", "preview"].flatMap((name) => [
          { source: `/hero/:dir/${name}.bin`, headers: forever },
          { source: `/hero/:dir/${name}.json`, headers: checked },
        ])),
  ],
  // The yachts were listed under /services before: those pages are under /yachts. The services are on the home page
  // (#services), each with its own page, /services/<name>, with no booking.
  redirects: async () => [
    { source: "/services", destination: "/#services", permanent: false },
    { source: "/services/page/1", destination: "/yachts", permanent: true },
    { source: "/yachts/page/1", destination: "/yachts", permanent: true },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
