import { beforeEach, describe, expect, it, vi } from "vitest";

// The admin panel and the studio, signed in to from one browser. Cookies, headers and the database are replaced.
const jar = new Map<string, string>();
let referer: string | null;
const draftOff = vi.fn();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void (value ? jar.set(name, value) : jar.delete(name)),
  }),
  headers: async () => new Headers(referer ? { referer } : {}),
  draftMode: async () => ({ disable: draftOff }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
}));
const users = {
  a: { id: "a", name: "Admin", email: "a@example.com", role: "ADMIN" as "ADMIN" | "SEO", active: true },
  s: { id: "s", name: "Seo", email: "s@example.com", role: "SEO" as const, active: true },
};
type Row = { id: string; userId: "a" | "s"; expiresAt: Date; lastSeenAt: Date };
const rows = new Map<string, Row>();
vi.mock("@/lib/server/db", () => ({
  db: {
    session: {
      create: async ({ data }: { data: Row }) => void rows.set(data.id, { ...data, lastSeenAt: new Date() }),
      deleteMany: async ({ where }: { where: { id?: string } }) => void (where.id && rows.delete(where.id)),
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = rows.get(where.id);
        return row ? { ...row, user: users[row.userId] } : null;
      },
    },
  },
}));

const { endSession, getRequestUser, getUser, requireUser, startSession } = await import("@/lib/server/session");
const meta = { ip: "1.2.3.4", userAgent: null };
const from = (path: string | null) => (referer = path && `http://localhost${path}`);

beforeEach(async () => {
  jar.clear();
  rows.clear();
  draftOff.mockClear();
  users.a.role = "ADMIN";
  from(null);
});

describe("one browser, two areas", () => {
  it("signing in to one leaves the other signed in", async () => {
    await startSession(users.s, meta);
    await startSession(users.a, meta);
    expect((await getUser("SEO"))?.id).toBe("s");
    expect((await getUser("ADMIN"))?.id).toBe("a");
  });

  it("a studio session does not open the admin panel: its own sign-in page is shown", async () => {
    await startSession(users.s, meta);
    await expect(requireUser("ADMIN")).rejects.toThrow("to /admin/login");
    expect((await requireUser("SEO")).id).toBe("s");
  });

  it("the cookie of one area is worth nothing in the other", async () => {
    await startSession(users.s, meta);
    jar.set("ss_session_admin", jar.get("ss_session_seo")!);
    expect(await getUser("ADMIN")).toBeNull();
  });

  it("an admin who was given another role is signed out of the admin panel", async () => {
    await startSession(users.a, meta);
    users.a.role = "SEO";
    expect(await getUser("ADMIN")).toBeNull();
  });
});

describe("the shared API", () => {
  it("uses the session of the page the request came from", async () => {
    await startSession(users.s, meta);
    await startSession(users.a, meta);
    from("/admin/boats");
    expect((await getRequestUser())?.id).toBe("a");
    from("/studio/boats");
    expect((await getRequestUser("ADMIN"))?.id).toBe("s");
  });

  it("does not fall back to the other account when the one of the page has ended", async () => {
    await startSession(users.s, meta);
    from("/admin/boats");
    expect(await getRequestUser()).toBeNull();
  });

  it("from another page, takes the role asked for first, then the other", async () => {
    await startSession(users.a, meta);
    expect((await getRequestUser("SEO"))?.id).toBe("a");
    await startSession(users.s, meta);
    expect((await getRequestUser("SEO"))?.id).toBe("s");
    expect((await getRequestUser("ADMIN"))?.id).toBe("a");
  });
});

describe("signing out", () => {
  it("ends only the area it was asked in", async () => {
    await startSession(users.s, meta);
    await startSession(users.a, meta);
    from("/admin");
    await endSession();
    expect(await getUser("ADMIN")).toBeNull();
    expect((await getUser("SEO"))?.id).toBe("s");
    expect(draftOff).not.toHaveBeenCalled();
    from("/studio");
    await endSession();
    expect(await getUser("SEO")).toBeNull();
    expect(draftOff).toHaveBeenCalled();
    expect(rows.size).toBe(0);
  });
});
