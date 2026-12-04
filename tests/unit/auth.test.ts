import { SignJWT } from "jose";
import { afterEach, describe, expect, it } from "vitest";
import { signSession, verifyToken } from "@/lib/server/jwt";
import { checkPassword, hashPassword } from "@/lib/server/password";
import { refreshToken } from "@/lib/server/refresh-token";

const SECRET = process.env.AUTH_SECRET!;
const later = () => new Date(Date.now() + 60 * 60 * 1000);

afterEach(() => {
  process.env.AUTH_SECRET = SECRET;
});

describe("password", () => {
  it("is stored as scrypt$salt$key, with a new salt each time", async () => {
    const a = await hashPassword("correct horse battery");
    const b = await hashPassword("correct horse battery");
    expect(a).toMatch(/^scrypt\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(a).not.toBe(b);
  });

  it("checks the right and a wrong password", async () => {
    const stored = await hashPassword("correct horse battery");
    expect(await checkPassword("correct horse battery", stored)).toBe(true);
    expect(await checkPassword("Correct horse battery", stored)).toBe(false);
  });

  it("is false for an unknown user (no stored hash)", async () => {
    expect(await checkPassword("anything", undefined)).toBe(false);
  });

  it("treats the same text written two ways (NFKC) as the same password", async () => {
    const stored = await hashPassword("ﬁsh boat 2026"); // "ﬁ" is one character, a ligature
    expect(await checkPassword("fish boat 2026", stored)).toBe(true);
  });
});

describe("session token (JWT)", () => {
  it("signs and reads back the session and user", async () => {
    const token = await signSession("sid-1", "user-1", later());
    expect(await verifyToken(token)).toEqual({ sid: "sid-1", userId: "user-1" });
  });

  it("is null for no token, a broken one and a changed one", async () => {
    const token = await signSession("sid-1", "user-1", later());
    expect(await verifyToken(undefined)).toBeNull();
    expect(await verifyToken("not.a.token")).toBeNull();
    expect(await verifyToken(token.slice(0, -2) + "xx")).toBeNull();
  });

  it("is null once it has expired", async () => {
    const token = await signSession("sid-1", "user-1", new Date(Date.now() - 1000));
    expect(await verifyToken(token)).toBeNull();
  });

  it("is null when signed with another secret", async () => {
    const token = await signSession("sid-1", "user-1", later());
    process.env.AUTH_SECRET = "another-secret-that-is-also-32-characters!";
    expect(await verifyToken(token)).toBeNull();
  });

  it("is null for a token of another issuer or audience", async () => {
    const key = new TextEncoder().encode(SECRET);
    const other = await new SignJWT({ sid: "s" }).setProtectedHeader({ alg: "HS256" }).setSubject("u").setIssuer("someone-else").setAudience("seaseekers-studio").setExpirationTime(later()).sign(key);
    expect(await verifyToken(other)).toBeNull();
  });

  it("throws when AUTH_SECRET is too short: a set-up error, not a bad token", async () => {
    process.env.AUTH_SECRET = "short";
    await expect(verifyToken("x.y.z")).rejects.toThrow(/AUTH_SECRET/);
  });
});

describe("refreshToken", () => {
  it("is the same for the same secret and changes with it", () => {
    const a = refreshToken();
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(refreshToken()).toBe(a);
    process.env.AUTH_SECRET = "another-secret-that-is-also-32-characters!";
    expect(refreshToken()).not.toBe(a);
  });
});
