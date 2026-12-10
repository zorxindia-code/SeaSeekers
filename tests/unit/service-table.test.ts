import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/db", () => ({ db: {} }));
const { replaceServices } = await import("@/lib/server/service-table");
import { defaults } from "@/lib/studio/defaults";

const fishing = "0b9f8a52-6c1e-4a7e-9d2b-3f4c5d6e7f80";

/** A stand-in for the database inside a transaction: what is there, and what is written */
function fakeTx(rows: unknown[] = []) {
  const written: { create: unknown[]; update: unknown[] } = { create: [], update: [] };
  const tx = {
    service: {
      findMany: async () => rows,
      deleteMany: async () => ({ count: 0 }),
      create: async (a: unknown) => void written.create.push(a),
      update: async (a: unknown) => void written.update.push(a),
    },
    amenity: { findMany: async () => [] },
    captain: { findMany: async () => [] },
    category: { findMany: async () => [{ id: fishing }] },
  };
  return { tx: tx as never, written };
}

describe("replaceServices: hour packages go to the database", () => {
  const yacht = {
    ...defaults["services.items"].items[0],
    packages: [{ hours: "1", services: [fishing, "9d8c7b6a-0000-4000-8000-000000000000"] }],
  };

  it("a new yacht is created with its packages; a service deleted meanwhile is left out", async () => {
    const { tx, written } = fakeTx();
    await replaceServices(tx, [yacht], "admin@example.com");
    const data = (written.create[0] as { data: { packages: unknown } }).data;
    expect(data.packages).toEqual([{ hours: "1", services: [fishing] }]);
  });

  it("changing only the packages of a yacht updates it", async () => {
    const row = { id: "row-1", slug: yacht.slug, amenities: [], ...Object.fromEntries(Object.keys(yacht).map((k) => [k, (yacht as Record<string, unknown>)[k]])) };
    const { tx, written } = fakeTx([{ ...row, packages: [], captainId: null, categoryId: null, sortOrder: 0 }]);
    await replaceServices(tx, [yacht], "admin@example.com");
    expect(written.update).toHaveLength(1);
    expect((written.update[0] as { data: { packages: unknown } }).data.packages).toEqual([{ hours: "1", services: [fishing] }]);
  });
});

describe("readServices-style packages: a price saved before is dropped", () => {
  it("only hours and services are written", async () => {
    const { tx, written } = fakeTx();
    const old = { ...defaults["services.items"].items[0], packages: [{ hours: "2", price: "123", services: [fishing] } as never] };
    await replaceServices(tx, [old], "admin@example.com");
    expect((written.create[0] as { data: { packages: unknown } }).data.packages).toEqual([{ hours: "2", services: [fishing] }]);
  });
});
