import { describe, expect, it } from "vitest";
import { BOAT_STATUSES, BOAT_STATUS_HINT, BOAT_STATUS_LABEL, isOnWebsite } from "@/lib/boats";
import { FLEET, fleetPhotos } from "@/lib/fleet";
import { IMAGE_SRC, imageKey } from "@/lib/images";
import { book, contact, whatsapp } from "@/lib/links";
import { altIssue, descriptionIssue, fitDescription, inDubai, seoIssues, titleIssue } from "@/lib/studio/seo";
import { tourSlug } from "@/lib/tours";
import type { Sections } from "@/lib/studio/defaults";

describe("images", () => {
  it.each(["/site/y48-main.webp", "/media/0123456789abcdef0123456789abcdef.webp"])("accepts %s", (src) => {
    expect(IMAGE_SRC.test(src)).toBe(true);
  });
  it.each([
    "/site/Y48.webp", // capitals
    "/site/y48.jpg",
    "/site/y48.webp?x=1",
    "https://evil.example/site/y48.webp",
    "javascript:alert(1)",
    "/other/y48.webp",
  ])("rejects %s", (src) => expect(IMAGE_SRC.test(src)).toBe(false));

  it("imageKey gives the same key for the local and the Cloudinary address", () => {
    expect(imageKey("https://res.cloudinary.com/acc/image/upload/v12/seaseekers/site/y48-main.webp")).toBe("/site/y48-main.webp");
    expect(imageKey("/site/y48-main.webp")).toBe("/site/y48-main.webp");
    expect(imageKey("something else")).toBe("something else");
  });
});

describe("fleetPhotos", () => {
  it("returns the photos as they are for a page not in the fleet", () => {
    expect(fleetPhotos("unknown", ["/site/a.webp"])).toEqual(["/site/a.webp"]);
  });

  it("starts with the showcase picture, then that boat's pictures, five at most", () => {
    const photos = fleetPhotos("yacht-rental", []);
    expect(photos[0]).toBe(FLEET[0].photo);
    expect(photos).toHaveLength(5);
    expect(new Set(photos).size).toBe(5);
    expect(photos.every((p) => p.includes("/site/y48-"))).toBe(true);
  });

  it("uses the service's Cloudinary copy instead of /site/… and shows it once", () => {
    const cloud = "https://res.cloudinary.com/acc/image/upload/v1/seaseekers/site/y48-1.webp";
    const photos = fleetPhotos("yacht-rental", [cloud, "/site/guests.webp"]);
    expect(photos).toContain(cloud);
    expect(photos).not.toContain("/site/y48-1.webp");
    expect(photos).not.toContain("/site/guests.webp"); // not a picture of our own boat
  });
});

describe("boats", () => {
  it("only AVAILABLE boats are on the website", () => {
    expect(BOAT_STATUSES.filter(isOnWebsite)).toEqual(["AVAILABLE"]);
  });
  it("every status has a label and a hint", () => {
    for (const s of BOAT_STATUSES) {
      expect(BOAT_STATUS_LABEL[s]).toBeTruthy();
      expect(BOAT_STATUS_HINT[s]).toBeTruthy();
    }
  });
});

describe("links", () => {
  const b = { name: "Sea Seakers", whatsapp: "971501234567", mobile: "+971 50 123 4567", phone: "(04) 123-4567", email: "hi@example.com" } as Sections["business"];

  it("whatsapp opens a chat with the number", () => {
    expect(whatsapp(b)).toBe("https://api.whatsapp.com/send/?phone=971501234567");
  });
  it("book prefills an encoded message", () => {
    const url = book(b, "Yacht & fishing");
    expect(url.startsWith(whatsapp(b) + "&text=")).toBe(true);
    expect(decodeURIComponent(url.split("&text=")[1])).toBe("Hello Sea Seakers, I would like to book: Yacht & fishing");
  });
  it("contact links keep only digits and + in tel:", () => {
    expect(contact(b)).toEqual([
      { label: "+971 50 123 4567", href: "tel:+971501234567" },
      { label: "(04) 123-4567", href: "tel:041234567" },
      { label: "hi@example.com", href: "mailto:hi@example.com" },
    ]);
  });
});

describe("tourSlug", () => {
  it.each([
    ["Burj Al Arab", "burj-al-arab"],
    ["Atlantis, The Palm!", "atlantis-the-palm"],
    ["  Dubai   Marina ", "dubai-marina"],
    ["Café Marina", "cafe-marina"],
    ["a_b--c", "a-b-c"],
  ])("%j → %s", (name, slug) => expect(tourSlug(name)).toBe(slug));
});

describe("studio SEO checks", () => {
  it("titleIssue: 30 to 60 characters", () => {
    expect(titleIssue("")).toBe("Title missing");
    expect(titleIssue("x".repeat(29))).toBe("Title too short");
    expect(titleIssue("x".repeat(30))).toBeNull();
    expect(titleIssue("x".repeat(60))).toBeNull();
    expect(titleIssue("x".repeat(61))).toBe("Title too long");
  });
  it("descriptionIssue: 70 to 160 characters", () => {
    expect(descriptionIssue("")).toBe("Description missing");
    expect(descriptionIssue("x".repeat(69))).toBe("Description too short");
    expect(descriptionIssue("x".repeat(70))).toBeNull();
    expect(descriptionIssue("x".repeat(161))).toBe("Description too long");
  });
  it("fitDescription fills up to 160 characters and never cuts a word", () => {
    expect(fitDescription("Short.", "More.", "x".repeat(160))).toBe("Short. More.");
    expect(fitDescription("", "Only this.")).toBe("Only this.");
    const first = `${"word ".repeat(18)}end.`;
    expect(fitDescription(`${first} ${"more ".repeat(30)}`)).toBe(first);
    const cut = fitDescription("word ".repeat(50));
    expect(cut.length).toBeLessThanOrEqual(160);
    expect(cut).toMatch(/word…$/);
  });
  it("inDubai says the place once", () => {
    expect(inDubai("Diving")).toBe("Diving in Dubai");
    expect(inDubai("Dubai Marina cruise")).toBe("Dubai Marina cruise");
  });
  it("seoIssues lists only the problems", () => {
    expect(seoIssues({ title: "x".repeat(40), description: "x".repeat(100) })).toEqual([]);
    expect(seoIssues({ title: "", description: "x".repeat(100) })).toEqual(["Title missing"]);
  });
  it.each([
    ["", "Missing"],
    ["   ", "Missing"],
    ["IMG_1234", "Too vague"],
    ["photo.jpg", "Too vague"],
    ["boat", "Too vague"],
    ["x".repeat(126), "Too long"],
    ["A 48 ft yacht at sunset by the Burj Al Arab", null],
  ])("altIssue(%j) → %j", (alt, issue) => expect(altIssue(alt)).toBe(issue));
});
