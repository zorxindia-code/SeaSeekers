import "server-only";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import type { Role } from "@/generated/prisma/client";
import { log } from "./log";
import { getRequestUser, type SessionUser } from "./session";
import { refreshStudio } from "./refresh";
import { issuesOf } from "./validate";

/** Thrown inside a route: becomes a JSON answer with this status */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

function failure(error: unknown) {
  // Not failures but signals of Next.js itself: `next build` tries every GET route, and stops it at connection()
  unstable_rethrow(error);
  if (error instanceof ApiError) return json({ error: error.message, fields: error.fields }, error.status);
  if (error instanceof z.ZodError) {
    const fields = issuesOf(error);
    return json({ error: fields[""] ?? "Some fields need another look", fields }, 422);
  }
  // Prisma: a unique value is taken / the row is gone
  const code = (error as { code?: string })?.code;
  if (code === "P2002") return json({ error: "That is already in use" }, 409);
  if (code === "P2025") return json({ error: "Not found" }, 404);
  // …or two changes met at the same moment, and the database let only one through
  if (code === "P2034") return json({ error: "Something else was being saved at the same moment. Please try again." }, 409);
  log.error({ err: error }, "studio api failed");
  return json({ error: "Something went wrong on the server" }, 500);
}

type Ctx<P> = { params: Promise<P> };

/**
 * A studio route: signed-in users only, errors turned into JSON. Two checks run before the handler, like middleware:
 * 1. the proxy (src/proxy.ts) has verified the signed token of the cookie;
 * 2. here the session is looked up in the database (signed out, turned off → 401) and the role is checked (→ 403).
 * `role`: that role only. `roles`: any of these. Neither: every signed-in user.
 */
export function route<P = Record<string, never>>(
  handler: (request: Request, args: { user: SessionUser; params: P }) => Promise<unknown>,
  {
    role,
    roles = role ? [role] : undefined,
    changes = true,
  }: { role?: Role; roles?: Role[]; /** false: nothing in the database is different afterwards */ changes?: boolean } = {},
) {
  return async (request: Request, ctx: Ctx<P>) => {
    try {
      const user = await getRequestUser(roles?.[0]);
      if (!user) throw new ApiError(401, "Please sign in again");
      const what = { userId: user.id, method: request.method, path: new URL(request.url).pathname };
      if (roles && !roles.includes(user.role)) {
        log.warn(what, "not allowed");
        throw new ApiError(403, roles.length === 1 && roles[0] === "ADMIN" ? "Only an admin can do this" : "You are not allowed to do this");
      }
      const answer = (await handler(request, { user, params: await ctx.params })) ?? { ok: true };
      if (changes && request.method !== "GET") {
        log.info(what, "studio change");
        refreshStudio(); // the studio reads its data again, once
      }
      return json(answer);
    } catch (error) {
      return failure(error);
    }
  };
}

/** The same without a session: signing in, and the bookings someone looks after themselves */
export const openRoute =
  <P = Record<string, never>>(handler: (request: Request, params: P) => Promise<unknown>) =>
  async (request: Request, ctx?: Ctx<P>) => {
    try {
      return json((await handler(request, ((await ctx?.params) ?? {}) as P)) ?? { ok: true });
    } catch (error) {
      return failure(error);
    }
  };

const MAX_JSON = 512 * 1024;

/**
 * The text of a body, read piece by piece and given up as soon as it is over the limit. Content-Length alone is not
 * enough: a body sent in chunks has none, and reading it whole first would let anyone fill the memory of the server.
 */
async function limitedText(request: Request, max: number) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const pieces: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      void reader.cancel().catch(() => {}); // the rest is not wanted
      throw new ApiError(413, "That is too much text");
    }
    pieces.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(pieces, size));
}

/** Reads and validates a JSON body */
export async function body<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new ApiError(415, "Expected JSON");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_JSON) throw new ApiError(413, "That is too much text");
  const raw = await limitedText(request, MAX_JSON);
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new ApiError(400, "Not valid JSON");
  }
  return schema.parse(value);
}

/**
 * Each proxy adds the address it was called from to the right of X-Forwarded-For; whatever stands further left was sent
 * by the visitor and may be made up. PROXY_HOPS is the number of our own proxies in front of the app.
 */
export function clientIp(request: Request) {
  const hops = Math.max(1, Math.floor(Number(process.env.PROXY_HOPS)) || 1);
  const chain = (request.headers.get("x-forwarded-for") ?? "").split(",").map((ip) => ip.trim()).filter(Boolean);
  return (chain.at(-hops) ?? chain[0] ?? "unknown").slice(0, 64);
}
