import { describe, expect, it } from "vitest";
import { defaults } from "@/lib/studio/defaults";
import { allSections } from "@/lib/studio/fields";
import {
  amenitySchema,
  captainSchema,
  boatSchema,
  bookingPatchSchema,
  orderPatchSchema,
  bookingSchema,
  issuesOf,
  loginSchema,
  newUserSchema,
  passwordSchema,
  postSchema,
  sectionSchema,
  userPatchSchema,
} from "@/lib/server/validate";

const booking = {
  service: "yacht-rental",
  name: "Ali",
  phone: "+971 50 123 4567",
  date: "2026-12-10",
  time: "16:00",
  hours: 2,
  guests: 4,
};

describe("bookingSchema", () => {
  it("accepts a booking and fills in the optional fields", () => {
    expect(bookingSchema.parse(booking)).toEqual({ ...booking, yacht: "", email: "", message: "", website: "" });
  });

  it("trims and lowercases the email", () => {
    expect(bookingSchema.parse({ ...booking, email: "  Ali@Example.COM " }).email).toBe("ali@example.com");
  });

  it.each([
    ["hours not in the list", { hours: 7 }, "hours"],
    ["too many guests", { guests: 51 }, "guests"],
    ["no guests", { guests: 0 }, "guests"],
    ["half a guest", { guests: 1.5 }, "guests"],
    ["bad time", { time: "25:00" }, "time"],
    ["bad date", { date: "10/12/2026" }, "date"],
    ["letters in phone", { phone: "call me" }, "phone"],
    ["too short phone", { phone: "12345" }, "phone"],
    ["empty name", { name: "   " }, "name"],
    ["two-line name", { name: "Ali\nBob" }, "name"],
    ["control character", { name: "Ali\u0007" }, "name"],
    ["half a character", { name: "Ali\ud800" }, "name"],
    ["SQL in the date", { date: "2026-12-10'; DROP TABLE x;--" }, "date"],
    ["a query object for text", { name: { contains: "" } }, "name"],
    ["bad service address", { service: "Yacht Rental" }, "service"],
  ])("rejects %s", (_, change, field) => {
    const r = bookingSchema.safeParse({ ...booking, ...change });
    expect(r.success).toBe(false);
    expect(Object.keys(issuesOf(r.error!))).toContain(field);
  });

  it("keeps whole emoji and other scripts", () => {
    expect(bookingSchema.parse({ ...booking, name: "മലയാളം علي 🛥️" }).name).toBe("മലയാളം علي 🛥️");
  });

  it("rejects fields it does not know", () => {
    expect(bookingSchema.safeParse({ ...booking, admin: true }).success).toBe(false);
  });
});

describe("issuesOf", () => {
  it("keeps the first problem of each field, keyed by its path", () => {
    const r = bookingSchema.safeParse({});
    const issues = issuesOf(r.error!);
    expect(issues).toHaveProperty("name");
    expect(issues).toHaveProperty("phone");
    expect(Object.values(issues).every((m) => typeof m === "string")).toBe(true);
  });
});

describe("postSchema", () => {
  const post = { title: "Sunset cruise", slug: "sunset-cruise", excerpt: "", body: "", cover: "", seoTitle: "", seoDescription: "", live: false };

  it("a draft may have no excerpt and body", () => expect(postSchema.safeParse(post).success).toBe(true));

  it("a live post needs both", () => {
    const r = postSchema.safeParse({ ...post, live: true });
    expect(r.success).toBe(false);
    expect(issuesOf(r.error!)).toMatchObject({ excerpt: expect.any(String), body: expect.any(String) });
  });

  it.each(["ab", "Sunset", "sunset--cruise", "-sunset", "sunset cruise"])("rejects the slug %j", (slug) => {
    expect(postSchema.safeParse({ ...post, slug }).success).toBe(false);
  });

  it("only takes pictures of this site as the cover", () => {
    expect(postSchema.safeParse({ ...post, cover: "/site/y48-main.webp" }).success).toBe(true);
    expect(postSchema.safeParse({ ...post, cover: "https://evil.example/x.webp" }).success).toBe(false);
  });
});

describe("users and sign-in", () => {
  it("loginSchema lowercases the email", () => {
    expect(loginSchema.parse({ email: "Admin@Example.com", password: "x" }).email).toBe("admin@example.com");
  });
  it("a new password has 12 characters or more", () => {
    expect(passwordSchema.safeParse({ current: "old", password: "short" }).success).toBe(false);
    expect(passwordSchema.safeParse({ current: "old", password: "long enough pw" }).success).toBe(true);
  });
  it("newUserSchema only knows the roles ADMIN and SEO", () => {
    const user = { name: "Sara", email: "sara@example.com", password: "a strong password", role: "SEO" };
    expect(newUserSchema.safeParse(user).success).toBe(true);
    expect(newUserSchema.safeParse({ ...user, role: "OWNER" }).success).toBe(false);
  });
  it("a change with nothing in it is refused", () => {
    expect(userPatchSchema.safeParse({}).success).toBe(false);
    expect(userPatchSchema.safeParse({ active: false }).success).toBe(true);
    expect(userPatchSchema.parse({ name: "Sara", email: " Sara@Example.com " })).toEqual({ name: "Sara", email: "sara@example.com" });
    expect(userPatchSchema.safeParse({ email: "not an email" }).success).toBe(false);
    expect(bookingPatchSchema.safeParse({}).success).toBe(false);
    expect(bookingPatchSchema.safeParse({ status: "CONFIRMED" }).success).toBe(true);
    expect(bookingPatchSchema.safeParse({ status: "LOST" }).success).toBe(false);
  });
});

describe("boats and amenities", () => {
  it("boatSchema turns numbers sent as text into numbers and fills defaults", () => {
    expect(boatSchema.parse({ serviceSlug: "fishing", name: "Blue", capacity: "12", pricePerHour: "450" })).toEqual({
      serviceSlug: "fishing",
      name: "Blue",
      description: "",
      photos: [],
      length: "",
      capacity: 12,
      pricePerHour: 450,
      status: "AVAILABLE",
    });
  });
  it("boatSchema refuses more than 10 photos and unknown statuses", () => {
    const base = { serviceSlug: "fishing", name: "Blue" };
    expect(boatSchema.safeParse({ ...base, photos: Array(11).fill("/site/a.webp") }).success).toBe(false);
    expect(boatSchema.safeParse({ ...base, status: "SUNK" }).success).toBe(false);
  });
  it("amenitySchema only takes known icons", () => {
    expect(amenitySchema.safeParse({ title: "Towels" }).success).toBe(true);
    expect(amenitySchema.safeParse({ title: "Towels", icon: "not-an-icon" }).success).toBe(false);
  });
});

describe("sectionSchema", () => {
  // The website falls back to this starting text: if it did not pass its own checks, the studio could not save it
  it.each(allSections.map((s) => [s.key, s] as const))("the starting text of %s is valid", (key, section) => {
    const r = sectionSchema(section).safeParse(defaults[key as keyof typeof defaults]);
    expect(r.success ? {} : issuesOf(r.error)).toEqual({});
  });

  it("business: checks email, WhatsApp and phone numbers closely", () => {
    const section = allSections.find((s) => s.key === "business")!;
    const r = sectionSchema(section).safeParse({ ...defaults.business, email: "nope", whatsapp: "+971 50", mobile: "call us" });
    expect(r.success).toBe(false);
    expect(Object.keys(issuesOf(r.error!)).sort()).toEqual(["email", "mobile", "whatsapp"]);
  });

  it("refuses links such as javascript:", () => {
    const section = allSections.find((s) => s.key === "business")!;
    const r = sectionSchema(section).safeParse({ ...defaults.business, instagram: "javascript:alert(1)" });
    expect(r.success).toBe(false);
    expect(issuesOf(r.error!)).toHaveProperty("instagram");
  });
});

describe("service details (captain, crew, guests, pricing, routes, safety)", () => {
  const section = allSections.find((s) => s.key === "services.items")!;
  const first = defaults["services.items"].items[0];
  const parse = (change: Record<string, unknown>) =>
    sectionSchema(section).safeParse({ ...defaults["services.items"], items: [{ ...first, ...change }] });

  const technema = {
    captain: "0b9f8a52-6c1e-4a7e-9d2b-3f4c5d6e7f80",
    guests: "15",
    crew: "2",
    price: "450",
    fullDayPrice: "8,000",
    routes: [
      { title: "1 hour trip", stops: ["Inside Marina water canal", "JBR beach", "Ain Dubai"] },
      { title: "2 hour trip", stops: ["Inside the Palm Jumeirah", "Five beach", "Burj Al Arab"] },
      { title: "2 hour trip", stops: ["Atlantis the Palm", "Atlantis the Royal", "JBR beach", "Ain Dubai"] },
    ],
    safety: ["Life jackets for everyone on board (kids too)", "Life rings", "Life raft for everyone"],
  };

  it("accepts the Technema 60 ft example and keeps numbers without commas", () => {
    const r = parse(technema);
    expect(r.success ? {} : issuesOf(r.error)).toEqual({});
    const item = (r.data as { items: Record<string, unknown>[] }).items[0];
    expect(item.fullDayPrice).toBe("8000");
    expect(item.routes).toHaveLength(3);
  });

  it("a service saved before these fields existed is still valid, with them empty", () => {
    const old = Object.fromEntries(Object.entries(first).filter(([k]) => !Object.keys(technema).includes(k) || k === "price"));
    const r = sectionSchema(section).safeParse({ ...defaults["services.items"], items: [old] });
    expect(r.success ? {} : issuesOf(r.error)).toEqual({});
    expect((r.data as { items: Record<string, unknown>[] }).items[0]).toMatchObject({ captain: "", guests: "", routes: [], safety: [] });
  });

  it("guests is one of the choices of its dropdown; anything else is read as not shown", () => {
    const item = (change: Record<string, unknown>) => (parse(change).data as { items: Record<string, unknown>[] }).items[0];
    expect(item({ guests: "50" }).guests).toBe("50");
    expect(item({ guests: "51" }).guests).toBe("");
    expect(item({ guests: "fifteen" }).guests).toBe("");
  });

  it("crew is one of the choices of its dropdown (1 to 10); anything else is read as not shown", () => {
    const item = (change: Record<string, unknown>) => (parse(change).data as { items: Record<string, unknown>[] }).items[0];
    expect(item({ crew: "10" }).crew).toBe("10");
    expect(item({ crew: "11" }).crew).toBe("");
    expect(item({ crew: "2 people" }).crew).toBe("");
  });

  it("captain keeps an id and reads anything else as none", () => {
    const item = (change: Record<string, unknown>) => (parse(change).data as { items: Record<string, unknown>[] }).items[0];
    expect(item({ captain: technema.captain }).captain).toBe(technema.captain);
    expect(item({ captain: "Ahmed" }).captain).toBe("");
    expect(item({ captain: 7 }).captain).toBe("");
  });

  it("the boat and the number of captains are no longer fields", () => {
    expect(parse({ spec: "Technema 60 ft" }).success).toBe(false);
    expect(parse({ captains: "1" }).success).toBe(false);
  });

  it("extras saved before they were taken out are dropped, not rejected", () => {
    const r = parse({ extras: [{ title: "Jet ski", price: "500" }] });
    expect(r.success ? {} : issuesOf(r.error)).toEqual({});
    expect((r.data as { items: Record<string, unknown>[] }).items[0]).not.toHaveProperty("extras");
  });

  it.each([
    ["full day price", { fullDayPrice: "8000 AED" }, "items.0.fullDayPrice"],
    ["a route with no places", { routes: [{ title: "1 hour trip", stops: [] }] }, "items.0.routes.0.stops"],
    ["a route with no name", { routes: [{ title: "", stops: ["JBR"] }] }, "items.0.routes.0.title"],
  ])("rejects %s", (_, change, path) => {
    const r = parse(change);
    expect(r.success).toBe(false);
    expect(issuesOf(r.error!)).toHaveProperty([path]);
  });
});

describe("captainSchema", () => {
  it("needs a name; the phone is optional", () => {
    expect(captainSchema.parse({ name: " Captain Ahmed " })).toEqual({ name: "Captain Ahmed", phone: "" });
    expect(captainSchema.safeParse({ name: "" }).success).toBe(false);
  });
  it("checks the phone when there is one", () => {
    expect(captainSchema.safeParse({ name: "Ahmed", phone: "+971 50 123 4567" }).success).toBe(true);
    expect(captainSchema.safeParse({ name: "Ahmed", phone: "call me" }).success).toBe(false);
  });
  it("refuses other fields", () => {
    expect(captainSchema.safeParse({ name: "Ahmed", admin: true }).success).toBe(false);
  });
});

describe("hour packages of a yacht", () => {
  const section = allSections.find((s) => s.key === "services.items")!;
  const first = defaults["services.items"].items[0];
  const fishing = "0b9f8a52-6c1e-4a7e-9d2b-3f4c5d6e7f80";
  const swimming = "1c0a9b63-7d2f-4b8f-8e3c-4a5d6e7f8091";
  const parse = (packages: unknown) => sectionSchema(section).safeParse({ ...defaults["services.items"], items: [{ ...first, packages }] });
  const saved = (packages: unknown) => (parse(packages).data as { items: { packages: unknown }[] }).items[0].packages;

  it("keeps each package's hours and services, as they are saved to the database", () => {
    const r = parse([
      { hours: "1", services: [fishing] },
      { hours: "3", services: [fishing, swimming] },
    ]);
    expect(r.success ? {} : issuesOf(r.error)).toEqual({});
    expect(saved([{ hours: "3", services: [fishing, swimming] }])).toEqual([{ hours: "3", services: [fishing, swimming] }]);
  });
  it("refuses two packages of the same length", () => {
    const twice = parse([
      { hours: "2", services: [] },
      { hours: "2", services: [] },
    ]);
    expect(twice.success ? {} : issuesOf(twice.error)).toHaveProperty("items.0.packages.1.hours");
  });
  it("a yacht saved before packages existed has none", () => {
    const { packages: _, ...old } = { ...first, packages: [] };
    const r = sectionSchema(section).safeParse({ ...defaults["services.items"], items: [old] });
    expect((r.data as { items: { packages: unknown }[] }).items[0].packages).toEqual([]);
  });
});

describe("a booking someone changes themselves (orderPatchSchema)", () => {
  const good = { date: "2027-01-10", time: "16:00", hours: 2, guests: 4, message: "Bring a cake" };
  const errors = (data: unknown) => {
    const r = orderPatchSchema.safeParse(data);
    return r.success ? {} : issuesOf(r.error);
  };

  it("takes the day, the time, how long and how many", () => {
    expect(orderPatchSchema.parse(good)).toEqual(good);
    expect(orderPatchSchema.parse({ ...good, message: undefined })).toMatchObject({ message: "" });
  });
  it("refuses a time, a length or a number of guests we do not offer", () => {
    expect(errors({ ...good, time: "25:00" })).toHaveProperty("time");
    expect(errors({ ...good, hours: 7 })).toHaveProperty("hours");
    expect(errors({ ...good, guests: 0 })).toHaveProperty("guests");
    expect(errors({ ...good, date: "10-01-2027" })).toHaveProperty("date");
  });
  it("leaves the yacht, the name and what it costs out: those are not theirs to change", () => {
    expect(errors({ ...good, yacht: "Another one" })).not.toEqual({});
    expect(errors({ ...good, status: "CONFIRMED" })).not.toEqual({});
    expect(errors({ ...good, name: "Someone else" })).not.toEqual({});
  });
});
