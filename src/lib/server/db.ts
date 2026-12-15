import "server-only";
import { setDefaultResultOrder } from "node:dns";
import { setDefaultAutoSelectFamily } from "node:net";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";

// A hosted database (Neon) has IPv4 and IPv6 addresses. On some networks IPv6 is half broken: the TCP connection opens,
// but the TLS handshake never completes. Node's "happy eyeballs" then picks the IPv6 address (it answers first) and the
// connection hangs until the pool's timeout (25 s), so every page and every click waited for it. Measured from here:
// over IPv6 all of 10 connections failed after 25 s, over IPv4 all of 30 connected in ~2.2 s. So: IPv4 only, first.
setDefaultResultOrder("ipv4first");
setDefaultAutoSelectFamily(false);

/**
 * The PostgreSQL pool, from DATABASE_URL. Without one (the build of the Docker image) every query fails soon, and the
 * site shows its starting text.
 */
function pool() {
  const given = process.env.DATABASE_URL ?? "";
  const known = URL.canParse(given);
  const url = new URL(known ? given : "postgresql://localhost/none");
  // A hosted database (Neon, Supabase…) is reached over the internet: always encrypted, with a certificate that is
  // checked. Its own ?sslmode= wins; on this machine or in the private Docker network there is no TLS.
  const hosted = /[a-z]\.[a-z]/i.test(url.hostname) && url.hostname !== "host.docker.internal";
  const ssl = url.searchParams.has("sslmode") ? undefined : hosted ? { rejectUnauthorized: true } : false;
  return {
    connectionString: url.toString(),
    ...(ssl !== undefined && { ssl }),
    // Vercel runs several copies of the app, each with a pool of its own; one server (next dev, Docker) has room for more.
    // An admin page asks 6 to 8 things at once: with fewer connections, the others wait their turn.
    max: process.env.VERCEL ? 5 : 10,
    // how long a query waits for a connection (a free one, or a new one) before it fails. A hosted database far away
    // takes 2 to 3 s for each new connection, more while it wakes up (Neon), and under `next dev` the first compile
    // keeps the server busy for seconds: 10 s was not always enough
    connectionTimeoutMillis: known ? (hosted ? 25_000 : 10_000) : 500,
    // a new connection to a hosted database is slow: keep them open for the next page instead of after 30 s
    idleTimeoutMillis: hosted ? 5 * 60_000 : 30_000,
  };
}

const create = () =>
  new PrismaClient({
    adapter: new PrismaPg(pool()),
    transactionOptions: { maxWait: 8000, timeout: 15000 },
    // shown nowhere, so not read unless asked for: the bookings can be read before its migration has run, too
    omit: { booking: { customerId: true } },
  });

// One client across hot reloads. After `prisma generate` changed the models or their fields (a new column), or
// DATABASE_URL or the pool settings above were changed, a running `next dev` would keep the old client, which does not
// know them ("Unknown field"): it is made again when what it was made for changes.
const fields = Object.entries(Prisma)
  .filter(([name]) => name.endsWith("ScalarFieldEnum"))
  .map(([name, list]) => `${name}=${Object.values(list as Record<string, string>).join(",")}`)
  .join(";");
const MODELS = `postgresql:${Object.values(Prisma.ModelName).join(",")}:${fields}:${JSON.stringify(pool())}`;
const store = globalThis as unknown as { prisma?: ReturnType<typeof create>; prismaModels?: string };
if (store.prisma && store.prismaModels !== MODELS) {
  void store.prisma.$disconnect().catch(() => {});
  store.prisma = undefined;
}
store.prismaModels = MODELS;
export const db = (store.prisma ??= create());
