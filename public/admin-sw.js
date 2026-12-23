/*
 * The service worker of the admin app (/admin only).
 *
 * It is served from the root so that it may be registered for the scope "/admin" — a worker can take a scope no wider
 * than its own folder, and nothing outside /admin is ever touched: the website has no worker and is not an app.
 *
 * What it does, and no more:
 *   1. shows a notification when a booking comes in (push), and tells any open admin page so it can sound a tone;
 *   2. opens the booking when the notification is tapped;
 *   3. answers a page asked for while offline with one plain page. Nothing else is cached — the panel always reads
 *      its bookings from the server, as it did before.
 */

const OFFLINE = "/admin-offline.html";
const SHELF = "ss-admin-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELF).then((shelf) => shelf.add(OFFLINE)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== SHELF).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

// Only whole pages of the panel, and only when the network fails: every API call, every booking and every piece of
// data goes straight to the server as before. The request itself is passed on untouched, so a sign-in redirect still
// works the way the browser expects.
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  const { origin, pathname } = new URL(event.request.url);
  if (origin !== self.location.origin || !pathname.startsWith("/admin")) return;
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE).then((page) => page ?? Response.error())));
});

self.addEventListener("push", (event) => {
  let news = {};
  try {
    news = event.data ? event.data.json() : {};
  } catch {
    news = { body: event.data ? event.data.text() : "" };
  }
  const title = news.title || "New booking";
  const url = news.url || "/admin/bookings?status=NEW";
  const options = {
    body: news.body || "",
    icon: "/icon.png",
    badge: "/icon.png",
    // one notification per booking: a second push about the same one replaces it instead of piling up
    tag: news.tag || "booking",
    renotify: true,
    requireInteraction: Boolean(news.requireInteraction),
    silent: false,
    vibrate: [180, 90, 180, 90, 300],
    timestamp: Date.now(),
    data: { url },
  };
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, options);
      // an admin page that is open plays the tone itself: a worker cannot make a sound
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of open) client.postMessage({ seaseekers: "booking", title, body: options.body, url });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/admin/bookings?status=NEW";
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // the app is already there: bring it forward and send it to the booking, rather than opening a second window
      for (const client of open) {
        if (new URL(client.url).pathname.startsWith("/admin")) {
          await client.focus();
          if ("navigate" in client) await client.navigate(url).catch(() => {});
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// "Send a test alert" in the panel, and the worker updating itself after a deployment
self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});
