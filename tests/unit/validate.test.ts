import { describe, expect, it } from "vitest";
import { defaults } from "@/lib/studio/defaults";
import { allSections } from "@/lib/studio/fields";
import {
  amenitySchema,
  boatSchema,
  bookingPatchSchema,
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
    ["bad service address", { service: "Yacht Rental" }, "service"],
  ])("rejects %s", (_, change, field) => {
    const r = bookingSchema.safeParse({ ...booking, ...change });
    expect(r.success).toBe(false);
    expect(Object.keys(issuesOf(r.error!))).toContain(field);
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
