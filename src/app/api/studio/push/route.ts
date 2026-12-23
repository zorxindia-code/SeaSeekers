import { z } from "zod";
import { headers } from "next/headers";
import { body, route } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { pushIsSetUp, sendAlert } from "@/lib/server/push";

// The browsers of one admin: turning booking alerts on for this one, off again, and asking whether they are on.
// Admins only — the SEO studio has nothing to do with bookings. Nothing here changes the website, so the panel's
// kept data is left alone (`changes: false`).

/** What the browser's own push service gave it. The address is the browser's; the two keys are what we encrypt with. */
const endpoint = z.url({ protocol: /^https$/ }).max(500);
const deviceSchema = z.object({
  endpoint,
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

const offSchema = z.object({ endpoint });

/** Is this browser set to get alerts, and may it ask at all? */
export const GET = route(
  async (request, { user }) => {
    const endpoint = new URL(request.url).searchParams.get("endpoint") ?? "";
    const device = endpoint ? await db.pushDevice.findFirst({ where: { endpoint, userId: user.id }, select: { id: true } }) : null;
    return { ready: pushIsSetUp, key: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "", on: Boolean(device) };
  },
  { role: "ADMIN", changes: false },
);

/** Alerts on, for this browser */
export const POST = route(
  async (request, { user }) => {
    const sub = await body(request, deviceSchema);
    const userAgent = (await headers()).get("user-agent")?.slice(0, 300) ?? null;
    // the same browser asking again (a renewed subscription, another admin on a shared computer) replaces the old row
    await db.pushDevice.upsert({
      where: { endpoint: sub.endpoint },
      create: { endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userId: user.id, userAgent },
      update: { p256dh: sub.keys.p256dh, auth: sub.keys.auth, userId: user.id, userAgent },
    });
    return { on: true };
  },
  { role: "ADMIN", changes: false },
);

/** Alerts off for this browser; the others keep theirs */
export const DELETE = route(
  async (request, { user }) => {
    const gone = await body(request, offSchema);
    await db.pushDevice.deleteMany({ where: { endpoint: gone.endpoint, userId: user.id } });
    return { on: false };
  },
  { role: "ADMIN", changes: false },
);

/** "Send a test alert": the same message a booking sends, to this admin's browsers only */
export const PUT = route(
  async (_request, { user }) => {
    const devices = await db.pushDevice.findMany({ where: { userId: user.id }, select: { id: true, endpoint: true, p256dh: true, auth: true } });
    const result = await sendAlert(devices, {
      title: "Test alert · Sea Seakers",
      body: "This is how a new booking will reach you.",
      url: "/admin/bookings?status=NEW",
      tag: "test",
    });
    return result;
  },
  { role: "ADMIN", changes: false },
);
