import "server-only";
import { z } from "zod";
import { AMENITY_ICONS } from "@/lib/amenities";
import { BOAT_STATUSES } from "@/lib/boats";
import { HOURS, MAX_GUESTS, STATUSES } from "@/lib/booking";
import type { Field, Section } from "@/lib/studio/fields";
import { IMAGE_SRC } from "@/lib/images";

const CONTROL = new RegExp("[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f]");
/** Half of an emoji or other letter (a lone surrogate): no real text has one, and JSON columns and web addresses refuse it */
const BROKEN = new RegExp("\\p{Cs}", "u");

const plain = (max: number, optional = false) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .refine((s) => optional || s.length > 0, "This is required")
    .refine((s) => !CONTROL.test(s) && !BROKEN.test(s), "Contains characters that are not allowed");
const oneLine = (max: number, optional = false) => plain(max, optional).refine((s) => !/[\r\n]/.test(s), "Must be a single line");

/** http(s), mailto, tel, a path of this site, or #section. Never javascript: and the like. */
const safeUrl = (s: string) =>
  /^#[\w-]+$/.test(s) || /^\/(?![/\\])[^\s\\]*$/.test(s) || (/^(https?:|mailto:|tel:)\S+$/i.test(s) && URL.canParse(s));

const uuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const imagePath = (optional = false) => z.string().refine((s) => (optional && s === "") || IMAGE_SRC.test(s), "Choose an image");

const slug = z
  .string()
  .trim()
  .min(3, "At least 3 characters")
  .max(80, "Keep it under 80 characters")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Small letters, numbers and single dashes only");

/** Text fields that hold a whole number (or "" when not given) */
const NUMBERS = new Set(["price", "offerPrice", "fullDayPrice"]);

function items<T extends z.ZodType>(f: Field, item: T) {
  const min = f.minItems ?? 0;
  const max = f.maxItems ?? 50;
  return z.array(item).min(min, `Needs at least ${min}`).max(max, `At most ${max}`);
}

function fieldSchema(f: Field): z.ZodType {
  switch (f.type) {
    case "text":
      if (f.key === "slug") return slug;
      return f.key === "focus"
        ? oneLine(20, true).refine((s) => !s || /^\d{1,3}% \d{1,3}%$/.test(s), "Write it like 54% 55%")
        : f.key === "highlight" ? oneLine(f.max ?? 160, true).default("")
        : NUMBERS.has(f.key) // added later: services saved before have none
          ? oneLine(f.max ?? 12, f.optional)
              .refine((s) => !s || /^\d{1,7}$/.test(s.replace(/[,\s]/g, "")), "A number only, like 450")
              .transform((s) => s.replace(/[,\s]/g, ""))
              .default("")
          : oneLine(f.max ?? 160, f.optional);
    case "area":
      return plain(f.max ?? 1200, f.optional);
    case "url":
      return oneLine(f.max ?? 400, f.optional).refine((s) => (f.optional && !s) || safeUrl(s), "Not a valid link");
    case "image":
      return imagePath(f.optional);
    case "strings":
      // an optional list of lines was added later: what was saved before has none
      return f.optional ? items(f, plain(f.max ?? 1200)).default([]) : items(f, plain(f.max ?? 1200));
    case "images":
      return items(f, imagePath());
    case "list": {
      // an optional list was added later: services saved before it have none
      const list = f.optional ? items(f, objectSchema(f.of!)).default([]) : items(f, objectSchema(f.of!));
      if (f.key === "packages")
        // one package for each length of trip
        return list.superRefine((rows, ctx) => {
          const seen = new Set<unknown>();
          rows.forEach(({ hours }, i) => {
            if (seen.has(hours)) ctx.addIssue({ code: "custom", path: [i, "hours"], message: "Another package has these hours" });
            seen.add(hours);
          });
        });
      if (!f.of!.some((x) => x.key === "slug")) return list;
      return list.superRefine((rows, ctx) => {
        const seen = new Set<unknown>();
        rows.forEach(({ slug, price, offerPrice, offerFrom, offerUntil }, i) => {
          if (seen.has(slug)) ctx.addIssue({ code: "custom", path: [i, "slug"], message: "Another one has this address" });
          seen.add(slug);
          // an offer is a lower price than the usual one
          if (offerPrice && !price) ctx.addIssue({ code: "custom", path: [i, "offerPrice"], message: "Add the usual price first" });
          else if (offerPrice && Number(offerPrice) >= Number(price)) ctx.addIssue({ code: "custom", path: [i, "offerPrice"], message: "Must be lower than the price" });
          if (offerFrom && offerUntil && offerFrom > offerUntil) ctx.addIssue({ code: "custom", path: [i, "offerFrom"], message: "Starts after it ends" });
        });
      });
    }
    case "categories":
    case "amenities":
      // the ids of amenities a service picked (or of the services a package includes); anything else is dropped, so older saved values never break the section
      return z.preprocess(
        (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string" && uuidLike.test(x)))] : []),
        z.array(z.string()).max(f.maxItems ?? 20, `At most ${f.maxItems ?? 20}`),
      );
    case "category":
    case "captain":
      // the id of the captain a service picked, or "" for none; anything else (added later, so text saved before has
      // none) is read as none. One that was deleted is dropped when the service is saved (service-table.ts).
      return z.preprocess((v) => (typeof v === "string" && uuidLike.test(v) ? v : ""), z.string());
    // added later: text saved before that does not have them
    // A value that is not one of the choices (empty, null, an old choice) is read as the first one: that is the
    // choice the form's dropdown shows for it, so saving never fails over something the editor cannot see
    case "select": {
      const values = f.options!.map(([v]) => v);
      return z.preprocess((v) => (typeof v === "string" && values.includes(v) ? v : values[0]), z.enum(values));
    }
    case "check":
      return z.boolean().default(false);
    case "date": // YYYY-MM-DD or "" (none); added later, so text saved before has none
      return z
        .string()
        .trim()
        .refine((s) => !s || (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))), "Choose a date")
        .default("");
  }
}

/**
 * Fields taken out of a form. Text saved before still has them: they are dropped when it is read or saved, so the
 * section stays valid (strict about every other unknown key) instead of falling back to the starting text.
 */
// services: the yacht a service was on, replaced by its own boats; the one service a yacht was under, replaced by
// the services each package includes; the extras of a yacht, taken out of the form
const RETIRED = new Set(["yacht", "category", "extras"]);

const objectSchema = (fields: Field[]) => {
  const known = new Set(fields.map((f) => f.key));
  const strict = z.strictObject(Object.fromEntries(fields.map((f) => [f.key, fieldSchema(f)])));
  return z.preprocess(
    (v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => known.has(k) || !RETIRED.has(k))) : v),
    strict,
  );
};

/** Email, WhatsApp and phone numbers are checked more closely than plain text */
function businessSchema(section: Section) {
  return objectSchema(section.fields).superRefine((v, ctx) => {
    const fail = (key: string, message: string) => ctx.addIssue({ code: "custom", path: [key], message });
    if (!z.email().safeParse(v.email).success) fail("email", "Not a valid email");
    if (!/^\d{8,15}$/.test(String(v.whatsapp))) fail("whatsapp", "Digits only, 8 to 15");
    for (const key of ["mobile", "phone"]) if (!/^\+?[\d\s()-]{7,30}$/.test(String(v[key]))) fail(key, "Not a valid number");
  });
}

export const sectionSchema = (section: Section): z.ZodType<Record<string, unknown>> =>
  section.key === "business" ? businessSchema(section) : objectSchema(section.fields);

export const postSchema = z
  .strictObject({
    title: oneLine(120),
    slug,
    excerpt: plain(300, true),
    body: plain(40_000, true),
    cover: imagePath(true),
    seoTitle: oneLine(120, true),
    seoDescription: plain(320, true),
    live: z.boolean(),
  })
  .superRefine((p, ctx) => {
    if (!p.live) return;
    for (const key of ["excerpt", "body"] as const)
      if (!p[key]) ctx.addIssue({ code: "custom", path: [key], message: "Needed before it can go on the website" });
  });
export type PostData = z.infer<typeof postSchema>;

export const altSchema = z.strictObject({ alt: oneLine(200, true) });

const email = z.string().trim().toLowerCase().max(160).pipe(z.email("Not a valid email"));
const password = z.string().min(12, "Use 12 characters or more").max(200, "Keep it under 200 characters");
const role = z.enum(["ADMIN", "SEO"]);

/** `area`: the sign-in page it was sent from, which lets in that role only */
export const loginSchema = z.strictObject({ email, password: z.string().min(1, "This is required").max(200), area: role.optional() });
export const passwordSchema = z.strictObject({ current: z.string().min(1, "This is required").max(200), password });
export const newUserSchema = z.strictObject({ name: oneLine(80), email, role, password });
export const userPatchSchema = z
  .strictObject({ name: oneLine(80), email, role, active: z.boolean(), password })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");
export const seedUserSchema = z.strictObject({ email, password });
export const uuidSchema = z.uuid();

/** An amenity a service can pick */
export const amenitySchema = z.strictObject({
  icon: z.enum(["", ...Object.keys(AMENITY_ICONS)] as [string, ...string[]]).default(""),
  title: oneLine(40),
  text: oneLine(120, true).default(""),
});
export const amenityPatchSchema = amenitySchema
  .extend({ sortOrder: z.number().int().min(0).max(10_000) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");

/** A captain a service can pick. The phone is for the team only. */
export const captainSchema = z.strictObject({
  name: oneLine(80),
  phone: oneLine(30, true)
    .refine((s) => !s || (/^\+?[\d\s().-]+$/.test(s) && /^\d{7,15}$/.test(s.replace(/\D/g, ""))), "Not a valid phone number")
    .default(""),
});
export const captainPatchSchema = captainSchema
  .extend({ sortOrder: z.number().int().min(0).max(10_000) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");

/** A service as the website shows it (table Category): name, picture, about */
export const categorySchema = z.strictObject({
  title: oneLine(60),
  slug,
  photo: imagePath(),
  // AED it adds to a trip when a visitor picks it; "" when it is free with the trip
  price: z
    .string()
    .trim()
    .regex(/^\d{0,8}$/, "Whole numbers only")
    .default(""),
  about: plain(3000, true).default(""),
});
export const categoryPatchSchema = categorySchema
  .extend({ sortOrder: z.number().int().min(0).max(10_000) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");

/** A boat under a service */
export const boatSchema = z.strictObject({
  serviceSlug: z.string().trim().regex(/^[a-z0-9-]{1,80}$/, "Choose a service"),
  name: oneLine(120),
  description: plain(1000, true).default(""),
  photos: z.array(imagePath()).max(10, "At most 10 photos").default([]),
  length: oneLine(40, true).default(""),
  capacity: z.coerce.number().int("Whole number").min(0, "0 or more").max(500, "500 at most").default(0),
  pricePerHour: z.coerce.number().int("Whole number").min(0, "0 or more").max(1_000_000, "Too high").default(0),
  status: z.enum(BOAT_STATUSES).default("AVAILABLE"),
});
export const boatPatchSchema = boatSchema
  .extend({ sortOrder: z.number().int().min(0).max(10_000) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");

/** The booking form of a service */
export const bookingSchema = z.strictObject({
  service: slug,
  yacht: oneLine(191, true).default(""),
  name: oneLine(80),
  // not asked in the form any more: the crew answers on WhatsApp. A page opened before may still send one.
  email: z.union([z.literal(""), email]).default(""),
  phone: oneLine(30).refine((s) => /^\+?[\d\s().-]+$/.test(s) && /^\d{7,15}$/.test(s.replace(/\D/g, "")), "Not a valid phone number"),
  date: z.iso.date("Choose a day"),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time"),
  hours: z.number().refine((h) => (HOURS as readonly number[]).includes(h), "Choose from the list"),
  guests: z.number("How many guests?").int("A whole number").min(1, "At least 1").max(MAX_GUESTS, `At most ${MAX_GUESTS}. For more, write to us on WhatsApp.`),
  message: plain(1000, true).default(""),
  /** hidden from people */
  website: z.string().max(200).default(""),
});

/**
 * What someone may change about a booking of their own, on /orders. The yacht, the service and the name on it are not
 * here: those make another booking, not a change to this one.
 */
export const orderPatchSchema = z.strictObject({
  date: z.iso.date("Choose a day"),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time"),
  hours: z.number().refine((h) => (HOURS as readonly number[]).includes(h), "Choose from the list"),
  guests: z.number("How many guests?").int("A whole number").min(1, "At least 1").max(MAX_GUESTS, `At most ${MAX_GUESTS}. For more, write to us on WhatsApp.`),
  message: plain(1000, true).default(""),
});

export const bookingPatchSchema = z
  .strictObject({
    status: z.enum(STATUSES),
    note: oneLine(1000, true),
    /** the crew's answer to a change the customer asked for: taken onto the booking, or turned down */
    asked: z.enum(["approve", "decline"]),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to change");

/** { "items.2.title": "This is required" } — the first problem of each field */
export const issuesOf = (error: z.ZodError) =>
  Object.fromEntries(error.issues.map((i) => [i.path.join("."), i.message]).reverse()) as Record<string, string>;

