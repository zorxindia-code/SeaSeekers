import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { db } from "./db";
import { secret } from "./jwt";
import { ORDERS } from "@/lib/links";
import { siteUrl } from "./site";

// Customers sign in with Google before they book. This has nothing to do with the accounts of the studio and the admin
// panel: another table, another cookie, and tokens for another audience, so neither can be used in place of the other.

const COOKIE = "ss_customer";
const LOGIN_COOKIE = "ss_google";
const ISSUER = "seaseekers";
const CUSTOMER = "seaseekers-customer";
const LOGIN = "seaseekers-google-login";
const DAY = 24 * 60 * 60;
const LIFETIME = 30 * DAY;
const LOGIN_LIFETIME = 10 * 60; // how long someone may take on Google's pages

const AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export type Customer = { id: string; name: string; email: string };

/** Without both keys there is no sign-in, and booking works without one */
export const googleLogin = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: "lax" as const, // sent when Google leads back here
  secure: process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "false",
  path: "/",
  maxAge,
});

const sign = (claims: Record<string, string>, audience: string, seconds: number) =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(`${seconds}s`)
    .sign(secret());

async function read(token: string | undefined, audience: string) {
  if (!token) return null;
  const key = secret();
  try {
    return (await jwtVerify(token, key, { algorithms: ["HS256"], issuer: ISSUER, audience })).payload;
  } catch {
    return null;
  }
}

/**
 * Where to go on after signing in: the bookings of the person, or the page of a yacht or a tour on this site, with the
 * boat and the hours that were chosen there, and the booking form open. Anything else leads to the home page.
 *
 * The chat asks for the sign-in with ?chat=1 instead: it has the trip already and books it in the talk itself, so the
 * page it comes back to must not open the booking form over it.
 */
export function backTo(asked: string | null) {
  const url = asked && URL.canParse(asked, "http://site.invalid") ? new URL(asked, "http://site.invalid") : null;
  if (!url || url.host !== "site.invalid") return "/";
  // their own bookings: there is nothing of the address to carry over
  if (url.pathname === ORDERS) return ORDERS;
  if (!/^\/(yachts|tours)\/[a-z0-9-]+$/.test(url.pathname)) return "/";
  if (url.searchParams.get("chat") === "1") return `${url.pathname}?chat=1`;
  const query = new URLSearchParams({ book: "1" });
  const boat = url.searchParams.get("boat");
  const hours = url.searchParams.get("hours");
  if (boat && /^[\w-]{1,64}$/.test(boat)) query.set("boat", boat);
  if (hours && /^\d{1,2}$/.test(hours)) query.set("hours", hours);
  return `${url.pathname}?${query}`;
}

/** Google only leads back to addresses registered with it: the one of the website, or this computer while developing */
function callbackUrl(request: Request) {
  const host = request.headers.get("host") ?? "";
  return /^localhost(:\d+)?$/.test(host) ? `http://${host}/api/auth/google/callback` : siteUrl("/api/auth/google/callback");
}

/** The address of Google's sign-in page. What is needed to check the answer is kept in a signed cookie. */
export async function startGoogleLogin(request: Request) {
  const random = () => randomBytes(32).toString("base64url");
  const [state, nonce, verifier] = [random(), random(), random()];
  const next = backTo(new URL(request.url).searchParams.get("next"));
  (await cookies()).set(LOGIN_COOKIE, await sign({ state, nonce, verifier, next }, LOGIN, LOGIN_LIFETIME), cookieOptions(LOGIN_LIFETIME));
  const query = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: callbackUrl(request),
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${AUTHORIZE}?${query}`;
}

/** What Google answered, read once: null when it does not belong to a sign-in started in this browser */
export async function readGoogleAnswer(request: Request) {
  const jar = await cookies();
  const login = await read(jar.get(LOGIN_COOKIE)?.value, LOGIN);
  jar.set(LOGIN_COOKIE, "", cookieOptions(0));
  const query = new URL(request.url).searchParams;
  if (!login || !query.get("state") || query.get("state") !== login.state) return null;
  return { code: query.get("code"), nonce: String(login.nonce), verifier: String(login.verifier), next: String(login.next) };
}

/** The code of the answer → who signed in. Throws when Google or its token does not agree. */
export async function googleProfile(request: Request, { code, nonce, verifier }: { code: string; nonce: string; verifier: string }) {
  const clientId = process.env.GOOGLE_CLIENT_ID!;
  const response = await fetch(TOKEN, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      client_id: clientId,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: callbackUrl(request),
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const answer = (await response.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!response.ok || !answer.id_token) throw new Error(`Google did not accept the code: ${response.status} ${answer.error ?? ""}`.trim());
  const { payload } = await jwtVerify(answer.id_token, keys, {
    algorithms: ["RS256"],
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: clientId,
  });
  if (payload.nonce !== nonce) throw new Error("The token of Google is for another sign-in");
  if (!payload.sub || typeof payload.email !== "string" || payload.email_verified !== true) throw new Error("Google has not verified the email address");
  const email = payload.email.toLowerCase();
  if (email.length > 160) throw new Error("The email address is too long");
  const name = (typeof payload.name === "string" ? payload.name.replace(/\s+/g, " ").trim() : "").slice(0, 80);
  return { googleId: payload.sub, email, name: name || email.split("@")[0].slice(0, 80) };
}

export async function signInCustomer({ googleId, email, name }: { googleId: string; email: string; name: string }) {
  const { id } = await db.customer.upsert({
    where: { googleId }, // an email address can change hands; Google's number for the person does not
    create: { googleId, email, name },
    update: { email, name, lastLoginAt: new Date() },
    select: { id: true },
  });
  (await cookies()).set(COOKIE, await sign({ sub: id }, CUSTOMER, LIFETIME), cookieOptions(LIFETIME));
  return id;
}

export async function getCustomer(): Promise<Customer | null> {
  // the token carries a time of its own, which is read against the clock: that belongs to the request, never to a
  // page built ahead of time
  await connection();
  const token = await read((await cookies()).get(COOKIE)?.value, CUSTOMER);
  if (!token?.sub) return null;
  return db.customer.findUnique({ where: { id: token.sub }, select: { id: true, name: true, email: true } });
}

export const signOutCustomer = async () => void (await cookies()).set(COOKIE, "", cookieOptions(0));
