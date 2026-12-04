import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cacheLife, cacheTag } from "next/cache";
import { cookies, draftMode } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import type { Role } from "@/generated/prisma/client";
import { db } from "./db";
import { log } from "./log";
import { COOKIE, signSession, verifyToken } from "./jwt";
import { refreshSession, sessionTag, STUDIO_TAG } from "./refresh";

const HOUR = 60 * 60 * 1000;
const LIFETIME = 12 * HOUR; // signed out after this, whatever happens
const IDLE = 2 * HOUR; // …or after this long without a request
const TOUCH = 5 * 60 * 1000; // how often lastSeenAt is written

export type SessionUser = { id: string; name: string; email: string; role: Role };

const hash = (sid: string) => createHash("sha256").update(sid).digest("hex");

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false",
  path: "/",
});

export async function startSession(userId: string, meta: { ip: string; userAgent: string | null }) {
  const sid = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + LIFETIME);
  await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await db.session.create({ data: { id: hash(sid), userId, expiresAt, ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300) } });
  (await cookies()).set(COOKIE, await signSession(sid, userId, expiresAt), { ...cookieOptions(), expires: expiresAt });
}

export async function endSession() {
  const jar = await cookies();
  const token = await verifyToken(jar.get(COOKIE)?.value);
  if (token) {
    await db.session.deleteMany({ where: { id: hash(token.sid) } });
    refreshSession(hash(token.sid)); // signed out on the next request, not when the kept session runs out
  }
  jar.set(COOKIE, "", { ...cookieOptions(), maxAge: 0 });
  (await draftMode()).disable();
}

/**
 * A session and its user, kept a minute so that a page does not wait a round trip to the database for them. Dropped at
 * once when it can no longer be trusted: signing out drops it (sessionTag), and so does every change in the panel
 * (STUDIO_TAG): a user turned off, given another role or another password. The times are checked on every request,
 * outside the kept copy.
 */
async function lookUp(id: string) {
  "use cache";
  cacheTag(sessionTag(id), STUDIO_TAG);
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const session = await db.session.findUnique({
    where: { id },
    select: { userId: true, expiresAt: true, lastSeenAt: true, user: { select: { id: true, name: true, email: true, role: true, active: true } } },
  });
  return session;
}

/** When each session was last written as seen by this server: the kept copy above may be a little older */
const touched = new Map<string, number>();

/** Signed token → session in the database → active user. Null at the first thing that does not hold. */
const readSession = cache(async () => {
  await connection(); // the time is read below: never while prerendering
  const token = await verifyToken((await cookies()).get(COOKIE)?.value);
  if (!token) return null;
  const id = hash(token.sid);
  const session = await lookUp(id);
  if (!session || session.userId !== token.userId || !session.user.active) return null;
  const now = Date.now();
  const lastSeen = Math.max(session.lastSeenAt.getTime(), touched.get(id) ?? 0);
  if (session.expiresAt.getTime() <= now || lastSeen + IDLE <= now) {
    touched.delete(id);
    await db.session.deleteMany({ where: { id } });
    return null;
  }
  // written in the background: the page does not wait a round trip to the database for it
  if (lastSeen + TOUCH <= now) {
    touched.set(id, now);
    void db.session.updateMany({ where: { id }, data: { lastSeenAt: new Date(now) } }).catch((err) => log.warn({ err }, "could not write when a session was last seen"));
  }
  const { user } = session;
  return { id, user: { id: user.id, name: user.name, email: user.email, role: user.role } satisfies SessionUser };
});

export const getUser = async (): Promise<SessionUser | null> => (await readSession())?.user ?? null;
export const getSessionId = async () => (await readSession())?.id ?? null;

/** Where each role works: the admin in /admin, the SEO specialist in /studio */
export const homeOf = (role: Role) => (role === "ADMIN" ? "/admin" : "/studio");

/**
 * For pages: the session is checked while the page reads its data, so the page waits one round trip to the database
 * instead of two. Nothing is shown before the check has passed (a visitor without the role is sent away), and the
 * proxy has already turned away anyone without a valid token, so the data is only read for a signed-in person.
 */
export async function withUser<T>(role: Role, read: () => Promise<T>): Promise<[SessionUser, T]> {
  await connection(); // the read may use the time (reports): only ever at request time, never while prerendering
  const data = read();
  data.catch(() => {}); // a visitor sent away: whatever the read did is not needed
  const user = await requireUser(role);
  return [user, await data];
}

/** For pages: each area is for one role only; anyone else is sent to their own area */
export async function requireUser(role: Role): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect(`${homeOf(role)}/login`);
  if (user.role !== role) redirect(homeOf(user.role));
  return user;
}
