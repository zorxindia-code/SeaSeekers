import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // migrations need a direct connection: Neon's pooled address (DATABASE_URL on Vercel) cannot run them, so its
  // unpooled one is used when there is one. The app itself always uses DATABASE_URL (src/lib/server/db.ts).
  // Through the pooler (pgbouncer) the migration lock is taken on one connection and freed on another, so it stays held
  // and the next migrate times out (P1002, pg_advisory_lock).
  datasource: { url: process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL || "" },
});
