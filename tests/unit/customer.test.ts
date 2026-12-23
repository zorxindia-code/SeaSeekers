import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The cookies, the database and Google are replaced: the tokens of "Google" are signed with a key made here
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void (value ? jar.set(name, value) : jar.delete(name)),
  }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
const upsert = vi.fn();
const findUnique = vi.fn();
vi.mock("@/lib/server/db", () => ({ db: { customer: { upsert: (a: unknown) => upsert(a), findUnique: (a: unknown) => findUnique(a) } } }));
vi.mock("@/lib/server/site", () => ({ siteUrl: (path: string) => new URL(path, "https://seaseakersyachts.com").toString() }));

const { backTo, getCustomer, signInCustomer } = await import("@/lib/server/customer");
const { verifyToken, signSession } = await import("@/lib/server/jwt");
const { GET: start } = await import("@/app/api/auth/google/route");
const { GET: callback } = await import("@/app/api/auth/google/callback/route");

const google = await generateKeyPair("RS256");
const PAGE = "/yachts/ocean-star?boat=b1&hours=3";
const BACK = "/yachts/ocean-star?book=1&boat=b1&hours=3";
const at = (path: string, host = "localhost:3001") => new Request(`http://${host}${path}`, { headers: { host } });

let claims: Record<string, unknown>;
let tokenRequest: URLSearchParams | null;

beforeEach(() => {
  jar.clear();
  tokenRequest = null;
  upsert.mockReset().mockResolvedValue({ id: "c1" });
  findUnique.mockReset().mockResolvedValue({ id: "c1", name: "Asha", email: "asha@example.com" });
  vi.stubEnv("GOOGLE_CLIENT_ID", "client-1");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-secret");
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    if (String(url).includes("/certs")) return Response.json({ keys: [{ ...(await exportJWK(google.publicKey)), kid: "k1", alg: "RS256" }] });
    tokenRequest = init!.body as URLSearchParams;
    const { iss = "https://accounts.google.com", aud = "client-1", ...rest } = claims as { iss?: string; aud?: string };
    const id_token = await new SignJWT(rest).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime("5m").sign(google.privateKey);
    return Response.json({ id_token });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Starts a sign-in; the query Google got */
async function started(host?: string) {
  const response = await start(at(`/api/auth/google?next=${encodeURIComponent(PAGE)}`, host));
  expect(response.status).toBe(303);
  const query = new URL(response.headers.get("location")!).searchParams;
  claims = { sub: "g-1", email: "Asha@Example.com", email_verified: true, name: "Asha", nonce: query.get("nonce") };
  return query;
}
const answered = async (query: string) => (await callback(at(`/api/auth/google/callback?${query}`))).headers.get("location");

describe("backTo()", () => {
  it("keeps the yacht, the boat and the hours, and opens the form", () => expect(backTo(PAGE)).toBe(BACK));
  it("keeps nothing else of the address", () => expect(backTo("/tours/skyline?x=1&hours=abc&boat=<b>")).toBe("/tours/skyline?book=1"));
  it("leaves the form shut when the chat is the one booking", () => expect(backTo("/yachts/ocean-star?chat=1")).toBe("/yachts/ocean-star?chat=1"));
  it.each([null, "", "/", "/admin", "//evil.example/yachts/a", "https://evil.example/yachts/a", "/\\evil.example/yachts/a", "/yachts/../admin", "javascript:alert(1)"])(
    "leads from %s to the home page",
    (next) => expect(backTo(next)).toBe("/"),
  );
});

describe("signing in with Google", () => {
  it("signs the customer in and goes back to the form", async () => {
    const query = await started();
    expect(query.get("redirect_uri")).toBe("http://localhost:3001/api/auth/google/callback");
    expect(await answered(`code=abc&state=${query.get("state")}`)).toBe(BACK);
    expect(tokenRequest!.get("code")).toBe("abc");
    expect(tokenRequest!.get("code_verifier")).toBeTruthy();
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { googleId: "g-1" }, create: { googleId: "g-1", email: "asha@example.com", name: "Asha" } }));
    expect(await getCustomer()).toMatchObject({ id: "c1" });
  });

  it("on the website, uses the address of SITE_URL whatever the Host header says", async () => {
    expect((await started("evil.example")).get("redirect_uri")).toBe("https://seaseakersyachts.com/api/auth/google/callback");
  });

  it("does not accept an answer with another state, or the same one twice", async () => {
    const query = await started();
    const good = `code=abc&state=${query.get("state")}`;
    expect(await answered("code=abc&state=other")).toBe("/");
    expect(await answered(good)).toBe("/"); // the first answer used the cookie up
    expect(upsert).not.toHaveBeenCalled();
  });

  it("goes back with a message after Cancel", async () => {
    const query = await started();
    expect(await answered(`error=access_denied&state=${query.get("state")}`)).toBe(`${BACK}&login=failed`);
  });

  it.each([
    ["another nonce", { nonce: "other" }],
    ["an email address that is not verified", { email_verified: false }],
    ["a token for another app", { aud: "client-2" }],
    ["a token from someone else", { iss: "https://evil.example" }],
  ])("refuses %s", async (_, wrong) => {
    const query = await started();
    claims = { ...claims, ...wrong };
    expect(await answered(`code=abc&state=${query.get("state")}`)).toBe(`${BACK}&login=failed`);
    expect(upsert).not.toHaveBeenCalled();
    expect(await getCustomer()).toBeNull();
  });

  it("is off without the keys", async () => {
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    expect((await start(at("/api/auth/google"))).status).toBe(404);
    expect((await callback(at("/api/auth/google/callback"))).status).toBe(404);
  });
});

describe("customers and the studio", () => {
  it("a customer's cookie opens no studio session, and the other way round", async () => {
    await signInCustomer({ googleId: "g-1", email: "a@example.com", name: "A" });
    expect(await verifyToken(jar.get("ss_customer"))).toBeNull();
    jar.set("ss_customer", await signSession("sid", "user-1", new Date(Date.now() + 60_000)));
    expect(await getCustomer()).toBeNull();
  });
});
