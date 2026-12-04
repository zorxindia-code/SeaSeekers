import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Unit tests of the code under src/lib and the API helpers: plain functions, run in Node, no database and no browser.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\//, replacement: at("./src/") },
      // Next.js gives server-only to the server build; outside Next it is an empty module
      { find: /^server-only$/, replacement: at("./tests/support/server-only.ts") },
    ],
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    setupFiles: ["tests/support/setup.ts"],
    restoreMocks: true,
    coverage: {
      provider: "v8",
      include: ["src/lib/**/*.{ts,tsx}"],
      reporter: ["text", "html"],
    },
  },
});
