import { afterEach, describe, expect, it, vi } from "vitest";
import { destroyImage, inCloudinary, publicIdOf } from "@/lib/server/cloudinary";
import { sameOrigin } from "@/lib/server/origin";

afterEach(() => vi.unstubAllEnvs());

describe("sameOrigin", () => {
  const request = (headers: Record<string, string>) => ({ headers: new Headers(headers) }) as Request;

  it("is true when Origin is this host", () => {
    expect(sameOrigin(request({ origin: "https://seaseakersyachts.com", host: "seaseakersyachts.com" }))).toBe(true);
  });
  it("is false for another site", () => {
    expect(sameOrigin(request({ origin: "https://evil.example", host: "seaseakersyachts.com" }))).toBe(false);
  });
  it("is false for an Origin that is not an address", () => {
    expect(sameOrigin(request({ origin: "null", host: "seaseakersyachts.com" }))).toBe(false);
  });
  it("without Origin, trusts only Sec-Fetch-Site: same-origin", () => {
    expect(sameOrigin(request({ "sec-fetch-site": "same-origin" }))).toBe(true);
    expect(sameOrigin(request({ "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(sameOrigin(request({}))).toBe(false);
  });
});

describe("cloudinary", () => {
  it("inCloudinary needs a full cloudinary:// address", () => {
    expect(inCloudinary()).toBe(false);
    vi.stubEnv("CLOUDINARY_URL", "https://key:secret@acc");
    expect(inCloudinary()).toBe(false);
    vi.stubEnv("CLOUDINARY_URL", "cloudinary://key@acc");
    expect(inCloudinary()).toBe(false);
    vi.stubEnv("CLOUDINARY_URL", "cloudinary://key:secret@acc");
    expect(inCloudinary()).toBe(true);
  });

  it("publicIdOf reads the name of one of our pictures", () => {
    expect(publicIdOf("https://res.cloudinary.com/acc/image/upload/v17/seaseekers/media/abc123.webp")).toBe("seaseekers/media/abc123");
    expect(publicIdOf("https://res.cloudinary.com/acc/image/upload/seaseekers/site/y48-main.webp")).toBe("seaseekers/site/y48-main");
  });

  it.each([
    "/site/y48-main.webp",
    "https://res.cloudinary.com/acc/image/upload/v1/other/site/a.webp",
    "https://evil.example/image/upload/seaseekers/site/a.webp",
  ])("publicIdOf is null for %s", (src) => expect(publicIdOf(src)).toBeNull());

  it("destroyImage does not call Cloudinary for an address that is not ours", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    await destroyImage("/site/y48-main.webp");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("destroyImage sends a signed request for one of ours", async () => {
    vi.stubEnv("CLOUDINARY_URL", "cloudinary://key:secret@acc");
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ result: "ok" }));
    await destroyImage("https://res.cloudinary.com/acc/image/upload/v1/seaseekers/media/abc.webp");
    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.cloudinary.com/v1_1/acc/image/destroy");
    const form = init!.body as FormData;
    expect(form.get("public_id")).toBe("seaseekers/media/abc");
    expect(form.get("api_key")).toBe("key");
    expect(form.get("signature")).toMatch(/^[0-9a-f]{40}$/);
    expect(form.get("api_secret")).toBeNull(); // the secret itself is never sent
  });

  it("destroyImage throws Cloudinary's message when it fails", async () => {
    vi.stubEnv("CLOUDINARY_URL", "cloudinary://key:secret@acc");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ error: { message: "Invalid signature" } }, { status: 401 }));
    await expect(destroyImage("https://res.cloudinary.com/acc/image/upload/seaseekers/media/abc.webp")).rejects.toThrow("Cloudinary destroy: Invalid signature");
  });
});
