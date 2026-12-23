import { describe, expect, it } from "vitest";
import { chatNote, guestCounts, lengthsOf, offerNow, priceNow, totalOf, type ChatYacht } from "@/lib/chat";

const yacht = (over: Partial<ChatYacht> = {}): ChatYacht => ({
  slug: "sea-ray-55",
  title: "Sea Ray 55 ft",
  summary: "An American-built Sea Ray 55 ft.",
  photos: [],
  price: 400,
  priceUnit: "hour",
  fullDay: 8000,
  guests: 18,
  crew: "2",
  points: [],
  packages: [],
  ...over,
  offer: over.offer ?? null,
});

describe("the lengths the chat offers", () => {
  it("offers a yacht's own packages when it has them", () => {
    const y = yacht({ packages: [{ hours: 2, services: [] }, { hours: 4, services: [] }] });
    expect(lengthsOf(y)).toEqual([2, 4]);
  });
  it("offers the usual lengths when a yacht has no packages", () => {
    expect(lengthsOf(yacht())).toEqual([1, 2, 3, 4, 6, 24]);
  });
});

describe("what the chat works the trip out to", () => {
  it("counts the hours of a yacht priced by the hour", () => {
    expect(totalOf(yacht(), 3, [])).toBe(1200);
  });
  it("adds what each service the admin priced costs", () => {
    const chosen = [
      { title: "Jet Ski", slug: "jet-ski", price: 500 },
      { title: "Honeymoon", slug: "honeymoon", price: 400 },
    ];
    expect(totalOf(yacht(), 3, chosen)).toBe(2100);
  });
  it("adds nothing for a service the admin has not priced yet", () => {
    expect(totalOf(yacht(), 2, [{ title: "Diving", slug: "diving", price: 0 }])).toBe(800);
  });
  it("asks for the price instead of inventing one when a yacht has none", () => {
    expect(totalOf(yacht({ price: 0 }), 3, [])).toBe(0);
  });
});

describe("what the crew and WhatsApp are told", () => {
  it("says the trip was booked in the chat, with the yacht and the length", () => {
    const note = chatNote(yacht(), 3, [], 1200);
    expect(note).toContain("Booked in the chat on the website.");
    expect(note).toContain("Sea Ray 55 ft — 3 hours — AED 1,200");
    expect(note).toContain("Total: AED 1,200");
  });
  it("names every service chosen, with what each one adds", () => {
    const note = chatNote(yacht(), 2, [
      { title: "Jet Ski", slug: "jet-ski", price: 500 },
      { title: "Diving", slug: "diving", price: 0 },
    ], 1300);
    expect(note).toContain("Services: Jet Ski (AED 500), Diving (included)");
  });
  it("leaves the services line out when nothing was added", () => {
    expect(chatNote(yacht(), 1, [], 400)).not.toContain("Services:");
  });
  it("leaves the total out while a yacht has no price to work from", () => {
    expect(chatNote(yacht({ price: 0 }), 3, [], 0)).not.toContain("Total:");
  });
  it("says the hours on the water, the occasion and anything else they told us", () => {
    const note = chatNote(yacht(), 3, [], 1200, { time: "16:00", occasion: "Birthday party", note: "A cake for six, please" });
    expect(note).toContain("On the water: 4:00 PM – 7:00 PM");
    expect(note).toContain("The occasion: Birthday party");
    expect(note).toContain("They say: A cake for six, please");
  });
  it("says a whole day as a whole day, not as an hour it ends at", () => {
    expect(chatNote(yacht(), 24, [], 8000, { time: "09:00" })).toContain("On the water: 9:00 AM, for the whole day");
  });
  it("leaves out what the visitor was not asked", () => {
    const note = chatNote(yacht(), 2, [], 800, { time: "10:00", occasion: "Fishing trip" });
    expect(note).not.toContain("They say:");
  });
});

describe("the offer on a yacht", () => {
  const deal = { value: 300, was: 400, from: "", until: "", off: 25 };

  it("is on when today lies in its days", () => {
    const y = yacht({ offer: { ...deal, from: "2026-12-01", until: "2026-12-31" } });
    expect(offerNow(y, "2026-12-23")?.off).toBe(25);
    expect(offerNow(y, "2026-12-01")?.off).toBe(25);
    expect(offerNow(y, "2026-12-31")?.off).toBe(25);
  });

  it("is off before its first day and after its last", () => {
    const y = yacht({ offer: { ...deal, from: "2026-12-01", until: "2026-12-31" } });
    expect(offerNow(y, "2026-11-30")).toBeNull();
    expect(offerNow(y, "2027-01-01")).toBeNull();
  });

  it("runs on without a first or a last day", () => {
    expect(offerNow(yacht({ offer: deal }), "2030-06-15")?.value).toBe(300);
  });

  it("stands aside until the browser says what day it is", () => {
    expect(offerNow(yacht({ offer: deal }), "")).toBeNull();
    expect(priceNow(yacht({ offer: deal }), "")).toBe(400);
  });

  it("is the price the chat works from while it runs", () => {
    const y = yacht({ offer: deal });
    expect(priceNow(y, "2026-12-23")).toBe(300);
    expect(totalOf(y, 3, [], priceNow(y, "2026-12-23"))).toBe(900);
    expect(totalOf(y, 3, [])).toBe(1200); // without it: the usual price
  });

  it("adds the services to the trip at the offer's price", () => {
    const y = yacht({ offer: deal });
    const extra = [{ slug: "jet-ski", title: "Jet ski", price: 250, hours: 0 }];
    expect(totalOf(y, 2, extra, priceNow(y, "2026-12-23"))).toBe(850);
  });

  it("tells the crew the trip was quoted at the offer", () => {
    const y = yacht({ offer: deal });
    const note = chatNote(y, 2, [], 600, { offer: deal });
    expect(note).toContain("Sea Ray 55 ft — 2 hours — AED 600"); // 2 × 300, not 2 × 400
    expect(note).toContain("Total: AED 600");
    expect(note).toContain("Offer: AED 300 per hour instead of AED 400 (25% off)");
  });

  it("says nothing of an offer when there is none", () => {
    expect(chatNote(yacht(), 2, [], 800)).not.toContain("Offer:");
  });
});

describe("how many guests the chat offers", () => {
  it("offers every seat of a small boat, and no more", () => {
    expect(guestCounts(3)).toEqual([1, 2, 3]);
    expect(guestCounts(15)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  });

  it("goes by fives past twenty, and always ends at the last seat", () => {
    expect(guestCounts(30)).toEqual([...Array.from({ length: 20 }, (_, i) => i + 1), 25, 30]);
    expect(guestCounts(22)).toEqual([...Array.from({ length: 20 }, (_, i) => i + 1), 22]);
  });

  it("stops at twenty for a yacht that says nothing of its seats", () => {
    expect(guestCounts(0)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });

  it("offers one seat on a boat that holds one", () => {
    expect(guestCounts(1)).toEqual([1]);
  });
});
