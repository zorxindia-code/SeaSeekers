import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// route() looks up the session in the database and drops Next's cache: both are replaced here, and the pino logger
// with spies, so a test can see what was logged
const getUser = vi.fn();
vi.mock("@/lib/server/session", () => ({ getRequestUser: () => getUser() }));
vi.mock("@/lib/server/refresh", () => ({ refreshStudio: vi.fn() }));
vi.mock("@/lib/server/log", () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { ApiError, body, clientIp, openRoute, route } = await import("@/lib/server/api");
const { refreshStudio } = await import("@/lib/server/refresh");
const { log } = await import("@/lib/server/log");

const admin = { id: "u1", name: "Admin", email: "a@example.com", role: "ADMIN" as const };
const seo = { ...admin, id: "u2", role: "SEO" as const };
const ctx = { params: Promise.resolve({}) };
const req = (method = "POST", init: RequestInit = {}) => new Request("http://localhost/api/studio/test", { method, ...init });

beforeEach(() => {
  getUser.mockReset();
  vi.mocked(refreshStudio).mockClear();
  for (const fn of Object.values(log)) vi.mocked(fn).mockClear();
});

describe("route()", () => {
  it("401 without a signed-in user", async () => {
    getUser.mockResolvedValue(null);
    const res = await route(async () => ({ ok: true }))(req(), ctx);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Please sign in again" });
  });

  it("403 for the wrong role, and logs a warning with pino", async () => {
    getUser.mockResolvedValue(seo);
    const handler = vi.fn();
    const res = await route(handler, { role: "ADMIN" })(req(), ctx);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("Only an admin can do this");
    expect(handler).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalledWith({ userId: "u2", method: "POST", path: "/api/studio/test" }, "not allowed");
  });

  it("runs the handler, answers its value with no-store, logs the change and refreshes the studio", async () => {
    getUser.mockResolvedValue(admin);
    const res = await route(async ({ method }, { user }) => ({ method, by: user.id }), { role: "ADMIN" })(req(), ctx);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ method: "POST", by: "u1" });
    expect(log.info).toHaveBeenCalledWith(expect.objectContaining({ userId: "u1" }), "studio change");
    expect(refreshStudio).toHaveBeenCalledOnce();
  });

  it("answers { ok: true } when the handler returns nothing", async () => {
    getUser.mockResolvedValue(admin);
    const res = await route(async () => undefined)(req(), ctx);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("does not refresh for GET or when changes is false", async () => {
    getUser.mockResolvedValue(admin);
    await route(async () => ({}))(req("GET"), ctx);
    await route(async () => ({}), { changes: false })(req("POST"), ctx);
    expect(refreshStudio).not.toHaveBeenCalled();
  });

  it("passes the params of the address", async () => {
    getUser.mockResolvedValue(admin);
    const res = await route<{ id: string }>(async (_r, { params }) => params)(req("GET"), { params: Promise.resolve({ id: "42" }) });
    expect(await res.json()).toEqual({ id: "42" });
  });

  it.each([
    ["ApiError", new ApiError(418, "Teapot", { name: "Bad" }), 418, { error: "Teapot", fields: { name: "Bad" } }],
    ["Prisma P2002 (taken)", Object.assign(new Error("x"), { code: "P2002" }), 409, { error: "That is already in use" }],
    ["Prisma P2025 (gone)", Object.assign(new Error("x"), { code: "P2025" }), 404, { error: "Not found" }],
    ["Prisma P2034 (conflict)", Object.assign(new Error("x"), { code: "P2034" }), 409, { error: expect.stringContaining("try again") }],
  ])("turns %s into JSON", async (_, error, status, json) => {
    getUser.mockResolvedValue(admin);
    const res = await route(async () => {
      throw error;
    })(req(), ctx);
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual(json);
    expect(log.error).not.toHaveBeenCalled();
  });

  it("turns a ZodError into 422 with the problem of each field", async () => {
    getUser.mockResolvedValue(admin);
    const res = await route(async () => z.strictObject({ name: z.string().min(1, "Required") }).parse({ name: "" }))(req(), ctx);
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "Some fields need another look", fields: { name: "Required" } });
  });

  it("hides any other error behind a 500 and logs it with pino", async () => {
    getUser.mockResolvedValue(admin);
    const boom = new Error("database password is hunter2");
    const res = await route(async () => {
      throw boom;
    })(req(), ctx);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Something went wrong on the server" });
    expect(log.error).toHaveBeenCalledWith({ err: boom }, "studio api failed");
  });

  it("leaves the signal that ends a prerender to Next.js, without logging it", async () => {
    const signal = Object.assign(new Error("During prerendering, `connection()` rejects"), { digest: "HANGING_PROMISE_REJECTION" });
    getUser.mockRejectedValue(signal);
    await expect(route(async () => ({}))(req("GET"), ctx)).rejects.toBe(signal);
    expect(log.error).not.toHaveBeenCalled();
  });
});

describe("openRoute()", () => {
  it("needs no session", async () => {
    const res = await openRoute(async () => ({ hello: 1 }))(req());
    expect(getUser).not.toHaveBeenCalled();
    expect(await res.json()).toEqual({ hello: 1 });
  });
  it("turns errors into JSON as well", async () => {
    const res = await openRoute(async () => {
      throw new ApiError(429, "Slow down");
    })(req());
    expect(res.status).toBe(429);
  });
});

describe("body()", () => {
  const schema = z.object({ n: z.number() });
  const json = (text: string, headers: Record<string, string> = {}) =>
    req("POST", { body: text, headers: { "content-type": "application/json", ...headers } });

  it("reads and checks a JSON body", async () => {
    expect(await body(json('{"n":1}'), schema)).toEqual({ n: 1 });
  });
  it("415 when it is not JSON", async () => {
    await expect(body(req("POST", { body: "n=1", headers: { "content-type": "text/plain" } }), schema)).rejects.toMatchObject({ status: 415 });
  });
  it("400 for broken JSON", async () => {
    await expect(body(json("{n:"), schema)).rejects.toMatchObject({ status: 400 });
  });
  it("413 for too much text", async () => {
    await expect(body(json(JSON.stringify({ n: 1, pad: "x".repeat(600_000) })), schema)).rejects.toMatchObject({ status: 413 });
  });
  it("413 for an endless body without a Content-Length, without reading it to the end", async () => {
    let sent = 0;
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent++;
        controller.enqueue(new Uint8Array(64 * 1024).fill(32));
      },
      cancel,
    });
    const init = { body: stream, duplex: "half", headers: { "content-type": "application/json" } } as RequestInit;
    await expect(body(req("POST", init), schema)).rejects.toMatchObject({ status: 413 });
    expect(sent).toBeLessThan(15); // 512 KB is 8 pieces
    expect(cancel).toHaveBeenCalled();
  });
  it("keeps letters that are split between two pieces", async () => {
    const bytes = new TextEncoder().encode('{"s":"കടൽ"}');
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const b of bytes) controller.enqueue(new Uint8Array([b]));
        controller.close();
      },
    });
    const init = { body: stream, duplex: "half", headers: { "content-type": "application/json" } } as RequestInit;
    expect(await body(req("POST", init), z.object({ s: z.string() }))).toEqual({ s: "കടൽ" });
  });
  it("throws a ZodError for the wrong shape", async () => {
    await expect(body(json('{"n":"1"}'), schema)).rejects.toBeInstanceOf(z.ZodError);
  });
});

describe("clientIp()", () => {
  const withFor = (value?: string) => new Request("http://localhost/", { headers: value ? { "x-forwarded-for": value } : {} });

  it("takes the address our one proxy added (the last one)", () => {
    expect(clientIp(withFor("6.6.6.6, 1.2.3.4"))).toBe("1.2.3.4");
  });
  it("with PROXY_HOPS=2 takes the second from the right", () => {
    vi.stubEnv("PROXY_HOPS", "2");
    expect(clientIp(withFor("6.6.6.6, 1.2.3.4, 10.0.0.1"))).toBe("1.2.3.4");
    vi.unstubAllEnvs();
  });
  it("is 'unknown' without the header", () => {
    expect(clientIp(withFor())).toBe("unknown");
  });
  it("is at most 64 characters", () => {
    expect(clientIp(withFor("x".repeat(200))).length).toBe(64);
  });
});
