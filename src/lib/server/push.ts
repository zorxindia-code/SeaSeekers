import "server-only";
// web-push 4 is an ES module with named exports only: a default import builds nowhere (Turbopack says so outright)
import { sendNotification, setVapidDetails } from "web-push";
import { dayLabel, hoursLabel, timeLabel } from "@/lib/booking";
import { db } from "./db";
import { log } from "./log";

// Word of a new booking, sent to the browsers of the admins who asked for it (Web Push). The booking itself is saved
// first and sent afterwards, outside the answer to the customer (`after` in the booking route): a push service that is
// slow or down never holds up a booking, and never fails one.
//
// Two keys (VAPID) say the push service may trust us; without them in the environment nothing is sent and nothing
// breaks — the panel then simply says alerts are not set up on this server.

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY ?? "";
/** who to write to about a push that goes wrong: the push services want a way to reach the site */
const CONTACT = process.env.VAPID_SUBJECT || process.env.SITE_URL || "https://seaseakersyachts.com";

/** Alerts can be sent at all: both keys are set */
export const pushIsSetUp = Boolean(PUBLIC_KEY && PRIVATE_KEY);

if (pushIsSetUp) setVapidDetails(CONTACT, PUBLIC_KEY, PRIVATE_KEY);

export type Alert = {
  title: string;
  body: string;
  /** where tapping it goes, inside the panel */
  url?: string;
  /** one notification per booking: the same tag replaces the older one */
  tag?: string;
};

type Device = { id: string; endpoint: string; p256dh: string; auth: string };

/** Every browser of every admin who still works here */
const admins = () =>
  db.pushDevice.findMany({
    where: { user: { role: "ADMIN", active: true } },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });

/**
 * Sends one alert to the given browsers. A browser the push service no longer knows (404 / 410: the app was removed,
 * or the subscription was renewed) is forgotten here, so the list does not fill up with dead ones.
 */
export async function sendAlert(devices: Device[], alert: Alert) {
  if (!pushIsSetUp || devices.length === 0) return { sent: 0, gone: 0, refused: 0, statuses: [] as number[], devices: devices.length };
  const payload = JSON.stringify(alert);
  const gone: string[] = [];
  const reached: string[] = [];
  const statuses: number[] = [];

  await Promise.all(
    devices.map(async (device) => {
      try {
        await sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, payload, {
          TTL: 3600, // an alert older than an hour is no longer news
          urgency: "high", // wake a phone that is dozing: a booking is worth it
        });
        reached.push(device.id);
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode ?? 0;
        if (status === 404 || status === 410) gone.push(device.id);
        else {
          statuses.push(status);
          log.warn({ err: error, status, endpoint: device.endpoint.slice(0, 60) }, "push alert failed");
        }
      }
    }),
  );

  if (gone.length) await db.pushDevice.deleteMany({ where: { id: { in: gone } } }).catch(() => {});
  // only the browsers that truly took it: a stamp on the others would say a device had been reached when it had not
  if (reached.length) await db.pushDevice.updateMany({ where: { id: { in: reached } }, data: { lastSentAt: new Date() } }).catch(() => {});
  return { sent: reached.length, gone: gone.length, refused: statuses.length, statuses, devices: devices.length };
}

export type BookingAlert = { ref: string; name: string; serviceTitle: string; yacht?: string; date: string; time: string; hours: number; guests: number };

const whereOf = (b: BookingAlert) => (b.yacht ? `${b.serviceTitle} — ${b.yacht}` : b.serviceTitle);
const whenOf = (t: Pick<BookingAlert, "date" | "time" | "hours" | "guests">) =>
  `${dayLabel(t.date)}, ${timeLabel(t.time)} · ${hoursLabel(t.hours)} · ${t.guests} guests`;
const pageOf = (ref: string) => `/admin/bookings?q=${encodeURIComponent(ref)}`;

/** One alert to every admin who turned them on. Never throws: an alert is never worth a failed booking. */
async function alertAdmins(ref: string, alert: Alert) {
  if (!pushIsSetUp) return;
  try {
    const devices = await admins();
    if (!devices.length) return;
    const result = await sendAlert(devices, alert);
    log.info({ ref, tag: alert.tag, ...result }, "booking alert sent");
  } catch (error) {
    log.error({ err: error, ref }, "booking alert failed");
  }
}

/** "New booking · Yacht Charter" on the phone of every admin who turned alerts on */
export const alertNewBooking = (b: BookingAlert) =>
  alertAdmins(b.ref, { title: `New booking · ${whereOf(b)}`, body: `${b.name} · ${whenOf(b)}`, url: pageOf(b.ref), tag: b.ref });

/** The customer called their trip off. `deleted`: the booking is gone too, so tapping it opens the whole list. */
export const alertCancelled = (b: BookingAlert, deleted = false) =>
  alertAdmins(b.ref, {
    title: `Cancelled by customer · ${whereOf(b)}`,
    body: `${b.name} · ${whenOf(b)}`,
    url: deleted ? "/admin/bookings" : pageOf(b.ref),
    tag: `${b.ref}-cancelled`,
  });

/** The customer asks for another day, time, length or number of guests: the crew have to approve it or turn it down */
export const alertChangeAsked = (b: BookingAlert, wanted: Pick<BookingAlert, "date" | "time" | "hours" | "guests">) =>
  alertAdmins(b.ref, { title: `Change asked for · ${whereOf(b)}`, body: `${b.name} · wants ${whenOf(wanted)}`, url: pageOf(b.ref), tag: `${b.ref}-change` });
