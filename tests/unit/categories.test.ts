import { describe, expect, it } from "vitest";
import { pageList } from "@/components/Pagination";
import { packagesOf, paragraphs, priceOf, servicesFor, slugify, tripCost } from "@/lib/categories";

describe("services (table Category)", () => {
  it("slugify makes an address from a name", () => {
    expect(slugify("Fishing & Cruising!")).toBe("fishing-cruising");
    expect(slugify("  Café Trip  ")).toBe("cafe-trip");
  });
  it("paragraphs: one per line, empty lines left out", () => {
    expect(paragraphs("One\r\n\n  Two  \n")).toEqual(["One", "Two"]);
    expect(paragraphs("")).toEqual([]);
  });
});

describe("pageList", () => {
  const show = (page: number, pages: number) => pageList(page, pages).map((n) => n ?? "…").join(" ");
  it("shows every page up to 7", () => {
    expect(show(1, 3)).toBe("1 2 3");
    expect(show(4, 7)).toBe("1 2 3 4 5 6 7");
  });
  it("leaves out pages far from the one shown", () => {
    expect(show(1, 12)).toBe("1 2 3 4 5 … 12");
    expect(show(6, 12)).toBe("1 … 5 6 7 … 12");
    expect(show(12, 12)).toBe("1 … 8 9 10 11 12");
  });
});

describe("packagesOf", () => {
  const cats = [
    { id: "a", slug: "fishing", title: "Fishing", photo: "", price: "500", about: "", sortOrder: 0 },
    { id: "b", slug: "swimming", title: "Swimming", photo: "", price: "", about: "", sortOrder: 1 },
  ];
  it("shortest first, with the services by name", () => {
    const out = packagesOf(
      [
        { hours: "3", services: ["a", "b"] },
        { hours: "1", services: [] },
      ],
      cats,
    );
    expect(out.map((p) => p.hours)).toEqual([1, 3]);
    expect(out[1].services.map((s) => s.title)).toEqual(["Fishing", "Swimming"]);
    // what the admin asks for each one; nothing given: free with the trip
    expect(out[1].services.map((s) => s.price)).toEqual([500, 0]);
  });
  it("leaves out a deleted service", () => {
    const out = packagesOf(
      [
        { hours: "2", services: ["a", "gone"] },
        { hours: "4", services: ["a"] },
      ],
      cats,
    );
    expect(out.map((p) => p.hours)).toEqual([2, 4]);
    expect(out[0].services.map((s) => s.slug)).toEqual(["fishing"]);
  });
  it("none saved: none", () => expect(packagesOf(undefined, cats)).toEqual([]));
});

describe("what a trip comes to", () => {
  const fishing = { title: "Fishing", slug: "fishing", price: 500 };
  const swim = { title: "Swimming", slug: "swimming", price: 0 };
  const jet = { title: "Jet ski", slug: "jet-ski", price: 150 };
  const total = (price: number, unit: string, hours: number, added: { price: number }[]) =>
    tripCost(price, unit, hours) + added.reduce((sum, s) => sum + s.price, 0);

  it("by the hour: the price times the hours", () => {
    expect(tripCost(450, "hour", 1)).toBe(450);
    expect(tripCost(450, "hour", 4)).toBe(1800);
  });
  it("by the day or the trip: the price as it is", () => {
    expect(tripCost(8000, "day", 4)).toBe(8000);
    expect(tripCost(8000, "trip", 2)).toBe(8000);
  });
  it("no price: nothing is shown for the trip", () => expect(tripCost(0, "hour", 3)).toBe(0));

  it("every service the admin priced is added to the trip", () => {
    expect(total(450, "hour", 2, [fishing, jet])).toBe(1550);
  });
  it("a service with no price yet costs nothing", () => {
    expect(total(450, "hour", 2, [swim])).toBe(900);
    // the admin gives it a price later: it is added from then on
    expect(total(450, "hour", 2, [{ ...swim, price: 300 }])).toBe(1200);
  });
  it("a price the admin wrote is read as a whole number of AED", () => {
    expect(priceOf("500")).toBe(500);
    expect(priceOf("")).toBe(0);
    expect(priceOf(undefined)).toBe(0);
    expect(priceOf("-20")).toBe(0);
    expect(priceOf("not a price")).toBe(0);
  });

  it("a length offers the services of its own package", () => {
    const packages = [
      { hours: 1, services: [swim] },
      { hours: 4, services: [fishing, jet] },
    ];
    expect(servicesFor(packages, 1).map((s) => s.slug)).toEqual(["swimming"]);
    expect(servicesFor(packages, 4).map((s) => s.slug)).toEqual(["fishing", "jet-ski"]);
    // a length with no package of its own offers nothing
    expect(servicesFor(packages, 2)).toEqual([]);
  });
  it("a yacht with no packages at all offers every service", () => {
    expect(servicesFor([], 3)).toEqual([]);
  });
});
