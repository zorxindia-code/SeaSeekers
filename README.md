This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## SEO studio

`/studio` is where the admin and the SEO specialist edit the website: text, Google titles and descriptions, share images,
alt text, business details and blog posts. **Save** keeps a change as a draft, shown in the preview beside the form; **Confirm & Publish** puts it on the website.

### Set up

1. Copy `.env.example` to `.env` and fill it in.
2. `npm run db:up` starts MySQL in Docker (port 3307).
3. `npm run db:deploy` creates the tables.
4. `npm run dev`. The first start creates the two accounts from `SEED_*` in `.env`, if there are no users yet.

Everything in Docker: `docker compose --profile app up -d --build` (http://localhost:3020). Behind https keep
`COOKIE_SECURE=true`; the reverse proxy must set `X-Forwarded-For` and pass the `Host` header on. With
more than one proxy in front (Cloudflare and nginx, say), set `PROXY_HOPS` to their number. The app is only reachable on
127.0.0.1; set `WEB_BIND=0.0.0.0` if the proxy runs on another machine.

### How it is put together

| Part | Where |
| --- | --- |
| What can be edited (forms **and** validation come from it) | `src/lib/studio/fields.ts` |
| Starting text, shown until something is published | `src/lib/content.ts`, `src/lib/studio/defaults.ts` |
| Tables | `prisma/schema.prisma` |
| JWT check before every studio request (middleware, called proxy in Next.js 16) | `src/proxy.ts` |
| Sessions: signed JWT with the session id in an HttpOnly cookie, the session in the database | `src/lib/server/session.ts` |
| Server-side validation (zod) | `src/lib/server/validate.ts` |
| Uploads (multer, then re-encoded with sharp) into `UPLOAD_DIR` | `src/lib/server/upload.ts` |
| Page editor and preview | `src/components/studio/PageEditor.tsx`, `Preview.tsx` |
| Draft preview: Next.js draft mode, and only for a signed-in user | `src/lib/server/site.ts` (`previewing`) |
| On-demand ISR: pages and their data stay cached until something is published (`refreshSite`) or saved (`refreshStudio`) | `src/lib/server/site.ts`, `refresh.ts`, `studio.ts` |
| API | `src/app/api/studio` |
| Log (pino, JSON lines on stdout) | `src/lib/server/log.ts` |

Nothing is fetched on a timer, so a change made directly in the database is not seen until the next save or publish, or a
restart of the server (it refreshes its pages once when it starts).

A session ends after 12 hours, or after 2 hours without a request. After ten wrong passwords for one
email from one address, that address has to wait 15 minutes.

## The admin panel as an app (PWA)

`/admin` — and only `/admin` — can be installed as an app on a phone, a tablet or a desktop. The website itself is
untouched: it keeps `src/app/manifest.ts` (`display: "browser"`) and has no service worker.

| Part | Where |
| --- | --- |
| The app's own manifest (scope and start address `/admin`) | `src/app/admin-app.webmanifest/route.ts` |
| Pointed at from the admin pages only | `src/app/admin/(app)/layout.tsx` (`metadata.manifest`) |
| Service worker: notifications, the tone, one offline page. Registered for the scope `/admin` | `public/admin-sw.js` |
| The bell: alerts on or off for this browser, a test alert, "Install the admin app" | `src/components/admin/AdminAlerts.tsx` |
| Sending an alert, and forgetting a browser the push service no longer knows | `src/lib/server/push.ts` |
| Turning alerts on, off, and the test (admins only) | `src/app/api/studio/push/route.ts` |
| One row per browser that asked for alerts | `PushDevice` in `prisma/schema.prisma` |

### Booking alerts

A booking sent from the website tells every admin who turned alerts on, after the customer has their answer (`after()`
in `src/app/api/bookings/route.ts`): a push service that is slow or down can never hold up or fail a booking.

Make the two keys once and put them in `.env` (both are needed; without them the panel says alerts are not set up):

```bash
npx web-push generate-vapid-keys --json
```

Alerts are turned on per browser, by the person using it: the bell in the top bar asks the browser for permission and
keeps the subscription under that admin's name. Turning them off there removes it again.

**The sound.** When the panel is open, the page itself plays a short tone. When it is closed, the device plays its own
notification sound — no browser lets a website choose the sound of a notification it is not watching. On a phone, pick
the tone in the system's notification settings for the browser or the installed app.

**iPhone and iPad.** Alerts need iOS 16.4 or later, and the panel has to be added to the Home Screen first (Share →
Add to Home Screen); Safari does not allow them for an ordinary tab. On Android, Windows and macOS the browser is enough,
installed or not.
