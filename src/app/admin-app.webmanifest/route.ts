// The admin panel as an installed app. Its own manifest, apart from the website's (src/app/manifest.ts, display
// "browser"): only /admin is an app, the website stays an ordinary website.
//
// It is served from the root, not from under /admin, so that the proxy never turns it into a sign-in redirect: a
// browser asks for the manifest again now and then, and it holds nothing that is not public anyway.

const manifest = {
  id: "/admin",
  name: "Sea Seakers Admin",
  short_name: "SS Admin",
  description: "Bookings, boats and the website of Sea Seakers.",
  // where the app opens, and what belongs to it: a link outside /admin opens in the browser, not in the app
  start_url: "/admin",
  scope: "/admin",
  display: "standalone",
  orientation: "any",
  background_color: "#0a2347",
  theme_color: "#0a2347",
  lang: "en",
  dir: "ltr",
  icons: [
    { src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/apple-icon.png", sizes: "180x180", type: "image/png", purpose: "any" },
  ],
  // held on the app's icon (long press / right click)
  shortcuts: [
    { name: "New bookings", short_name: "New", url: "/admin/bookings?status=NEW" },
    { name: "All bookings", short_name: "Bookings", url: "/admin/bookings" },
  ],
};

export function GET() {
  return new Response(JSON.stringify(manifest, null, 2), {
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
