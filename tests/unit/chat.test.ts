import { describe, expect, it } from "vitest";
import { chatNote, lengthsOf, totalOf, type ChatYacht } from "@/lib/chat";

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
