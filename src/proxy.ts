import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/server/db";
import { COOKIES, verifyToken } from "@/lib/server/jwt";
import { sameOrigin } from "@/lib/server/origin";
import { pagesOf, readServicesPage } from "@/lib/services";

// Middleware (called Proxy since Next.js 16) for the SEO studio (/studio) and the admin panel (/admin): checks the JWT in the session cookie before any studio
// page or API route runs. The database session and the role are checked again in the page / route itself.

const OPEN = new Set(["/studio/login", "/admin/login", "/api/studio/auth/login"]);

function secured(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "same-origin");
  return response;
}

/**
 * A page that streams has already answered 200 when it finds out there is nothing to show, so this is checked first:
 * an unknown address gets a real 404, which is what Google expects
 */
const orNotFound = (request: NextRequest, known: boolean) =>
  known ? NextResponse.next() : NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });

// The addresses that exist are kept, so a visit to a service or a post does not first wait a round trip to the
// database (far away: ~250 ms each). An address in the list goes through at once, and a list older than KEEP is read
// again in the background. An address not in the list is asked about again before it gets a 404, so a service or post
// published a moment ago is never turned away.
//
// Only an address that is not in the list waits for the database, and for no more than WAIT: before, a database that
// was slow to answer (Neon waking up, a new connection that hangs) held every click on the pager or a service for up
// to 25 s, which looked like a link that did nothing. Without an answer in time the page decides itself (it shows the
// not-found page too, but after a 200 has started).
const KEEP = 30_000;
const WAIT = 6_000;
type Known = { at: number; slugs: Set<string> };
type ServicesKnown = Known & { count: number };
let posts: Known | null = null;
let servicesKnown: ServicesKnown | null = null;
const fresh = (k: Known) => Date.now() - k.at < KEEP;

/** The answer, or null when there is none within WAIT (the read goes on, and is kept when it comes) */
const inTime = <T,>(read: Promise<T>) =>
  Promise.race([read.catch(() => null), new Promise<null>((done) => setTimeout(done, WAIT, null))]);

// one read at a time, however many pages are asked for meanwhile
let readingPosts: Promise<Known | null> | null = null;
const readPosts = () =>
  (readingPosts ??= db.post
    .findMany({ where: { publishedSlug: { not: null } }, select: { publishedSlug: true } })
    .then((rows) => (posts = { at: Date.now(), slugs: new Set(rows.map((r) => r.publishedSlug!)) }))
    .catch(() => null)
    .finally(() => (readingPosts = null)));

async function postExists(slug: string) {
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) return false; // no need to ask the database
  if (posts?.slugs.has(slug)) {
    if (!fresh(posts)) void readPosts();
    return true;
  }
  const now = await inTime(readPosts());
  return now ? now.slugs.has(slug) : true; // without an answer, let the page decide
}

/** The addresses of the published services, or of the starting ones (not kept: the database is asked again next time) */
let readingServices: Promise<ServicesKnown | null> | null = null;
const readServices = () =>
  (readingServices ??= db.service
    .findMany({ select: { slug: true }, orderBy: { sortOrder: "asc" } })
    .then((rows) => {
      const slugs = rows.map((r) => r.slug);
      const known = { at: Date.now(), slugs: new Set(slugs), count: slugs.length };
      servicesKnown = known;
      return known;
    })
    .catch(() => null)
    .finally(() => (readingServices = null)));

/** The addresses of the services (table Category), whose pages have no booking */
let categoriesKnown: Known | null = null;
let readingCategories: Promise<Known | null> | null = null;
const readCategories = () =>
  (readingCategories ??= db.category
    .findMany({ select: { slug: true } })
    .then((rows) => (categoriesKnown = { at: Date.now(), slugs: new Set(rows.map((r) => r.slug)) }))
    .catch(() => null)
    .finally(() => (readingCategories = null)));

async function categoryExists(slug: string) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return false;
  if (categoriesKnown?.slugs.has(slug)) {
    if (!fresh(categoriesKnown)) void readCategories();
    return true;
  }
  const now = await inTime(readCategories());
  return now ? now.slugs.has(slug) : true; // without an answer, let the page decide
}

async function serviceExists(name: string, page: string | undefined) {
  const ok = (k: ServicesKnown) => (page ? readServicesPage(page, pagesOf(k.count)) !== null : k.slugs.has(name));
  if (servicesKnown && ok(servicesKnown)) {
    if (!fresh(servicesKnown)) void readServices();
    return true;
  }
  const now = await inTime(readServices());
  return now ? ok(now) : true; // without an answer, let the page decide
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const [, top, name, page] = pathname.split("/");
  const preview = request.cookies.has("__prerender_bypass"); // the page decides, and shows drafts to editors only
  if (top === "blog") return orNotFound(request, preview || (await postExists(name)));
  if (top === "yachts") {
    if (preview || (await serviceExists(name, page))) return NextResponse.next();
    // a yacht that became a service (Services page of the admin): its old address leads to the service
    if (name !== "page" && (await categoryExists(name))) return NextResponse.redirect(new URL(`/services/${name}`, request.url), 308);
    return orNotFound(request, false);
  }
  if (top === "services") {
    // the yachts were under /services before: their old addresses (shared, and known to Google) lead to the new ones
    const moved = (to: string) => NextResponse.redirect(new URL(to, request.url), 308);
    if (name === "page" && page) return moved(`/yachts/page/${page}`);
    if (preview || (await categoryExists(name))) return NextResponse.next();
    if (await serviceExists(name, undefined)) return moved(`/yachts/${name}`);
    return orNotFound(request, false);
  }
  const api = pathname.startsWith("/api/");

  if (api && !["GET", "HEAD"].includes(request.method) && !sameOrigin(request))
    return secured(NextResponse.json({ error: "Not allowed from another site" }, { status: 403 }));

  // a page needs the session of its own area; the API is shared by both, and picks the session itself (session.ts)
  const names = api ? Object.values(COOKIES) : [top === "admin" ? COOKIES.ADMIN : COOKIES.SEO];
  const signedIn = async () => {
    for (const name of names) if (await verifyToken(request.cookies.get(name)?.value)) return true;
    return false;
  };
  if (OPEN.has(pathname) || (await signedIn())) return secured(NextResponse.next());

  if (api) return secured(NextResponse.json({ error: "Please sign in again" }, { status: 401 }));
  const area = top === "admin" ? "/admin" : "/studio"; // each area has a sign-in page of its own
  const login = new URL(`${area}/login`, request.url);
  if (pathname !== area) login.searchParams.set("next", pathname);
  return secured(NextResponse.redirect(login));
}

export const config = { matcher: ["/studio/:path*", "/admin/:path*", "/api/studio/:path*", "/blog/:slug", "/services/:slug", "/services/page/:page", "/yachts/:slug", "/yachts/page/:page"] };
