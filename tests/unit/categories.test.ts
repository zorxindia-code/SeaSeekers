import { describe, expect, it } from "vitest";
import { pageList } from "@/components/Pagination";
import { packagesOf, paragraphs, slugify } from "@/lib/categories";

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
    { id: "a", slug: "fishing", title: "Fishing", photo: "", about: "", sortOrder: 0 },
    { id: "b", slug: "swimming", title: "Swimming", photo: "", about: "", sortOrder: 1 },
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
