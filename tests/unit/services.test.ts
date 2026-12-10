import { describe, expect, it } from "vitest";
import { offerOf, pagesOf, priceOf, readServicesPage, SERVICES_PER_PAGE, servicesHref } from "@/lib/services";

describe("priceOf", () => {
  it("formats the price and its unit", () => {
    expect(priceOf({ price: "1450", priceUnit: "hour" })).toEqual({ amount: "AED 1,450", per: "per hour", value: 1450 });
  });
  it("has no unit text for an unknown unit", () => {
    expect(priceOf({ price: "300", priceUnit: "week" })?.per).toBe("");
  });
  it.each(["", "0", "-5", "abc"])("is null for %j", (price) => {
    expect(priceOf({ price, priceUnit: "hour" })).toBeNull();
  });
});

describe("offerOf", () => {
  const s = { price: "1000", priceUnit: "hour", offerPrice: "750", offerUntil: "2026-12-31", offerFrom: "2026-12-01" };

  it("gives the lower price, the usual one and the saving", () => {
    expect(offerOf(s)).toEqual({ amount: "AED 750", was: "AED 1,000", per: "per hour", from: "2026-12-01", until: "2026-12-31", off: 25 });
  });
  it("is null without an offer price", () => expect(offerOf({ ...s, offerPrice: "" })).toBeNull());
  it("is null when the offer is not lower", () => {
    expect(offerOf({ ...s, offerPrice: "1000" })).toBeNull();
    expect(offerOf({ ...s, offerPrice: "1200" })).toBeNull();
  });
  it("is null without a usual price", () => expect(offerOf({ ...s, price: "" })).toBeNull());
  it("has empty dates when none are set", () => {
    const o = offerOf({ price: "100", priceUnit: "trip", offerPrice: "90", offerUntil: "" });
    expect(o).toMatchObject({ from: "", until: "", off: 10 });
  });
});

describe("paging", () => {
  it("pagesOf rounds up", () => {
    expect(pagesOf(0)).toBe(0);
    expect(pagesOf(SERVICES_PER_PAGE)).toBe(1);
    expect(pagesOf(SERVICES_PER_PAGE + 1)).toBe(2);
  });
  it("servicesHref: page 1 is /yachts (the yachts were under /services before)", () => {
    expect(servicesHref(1)).toBe("/yachts");
    expect(servicesHref(3)).toBe("/yachts/page/3");
  });
  it("readServicesPage accepts 2 up to the last page only", () => {
    expect(readServicesPage("2", 3)).toBe(2);
    expect(readServicesPage("3", 3)).toBe(3);
    expect(readServicesPage("1", 3)).toBeNull(); // page 1 lives at /services
    expect(readServicesPage("4", 3)).toBeNull();
    expect(readServicesPage("02", 3)).toBeNull();
    expect(readServicesPage("2abc", 3)).toBeNull();
    expect(readServicesPage("99999", 99999)).toBeNull();
  });
});
