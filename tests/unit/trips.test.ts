import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasPassed, overlaps } from "@/lib/booking";

// Moving a trip in the admin panel, and what the crew's phones are told when the customer changes their mind
const findMany = vi.fn();
const findUnique = vi.fn();
const findFirst = vi.fn();
const update = vi.fn();
const alertCancelled = vi.fn();
const alertChangeAsked = vi.fn();
vi.mock("@/lib/server/db", () => {
  const booking = {
    findMany: (a: unknown) => findMany(a),
    findUnique: (a: unknown) => findUnique(a),
    findFirst: (a: unknown) => findFirst(a),
    update: (a: unknown) => update(a),
    deleteMany: async () => ({ count: 1 }),
  };
  return { db: { booking, $transaction: (work: (tx: unknown) => unknown) => work({ booking, $executeRaw: async () => 1 }) } };
});
vi.mock("@/lib/server/session", () => ({ getRequestUser: async () => ({ id: "u1", role: "ADMIN" }) }));
vi.mock("@/lib/server/customer", () => ({ getCustomer: async () => ({ id: "c1" }) }));
vi.mock("@/lib/server/refresh", () => ({ refreshBookings: vi.fn(), refreshStudio: vi.fn() }));
vi.mock("@/lib/server/site", () => ({ publishedSite: async () => ({}) }));
vi.mock("@/lib/server/boats", () => ({ bookable: async () => [] }));
vi.mock("@/lib/services", () => ({ getService: () => undefined }));
vi.mock("@/lib/server/push", () => ({ alertCancelled: (...a: unknown[]) => alertCancelled(...a), alertChangeAsked: (...a: unknown[]) => alertChangeAsked(...a) }));
vi.mock("next/server", () => ({ after: (work: () => unknown) => void work() }));

const admin = await import("@/app/api/studio/bookings/[id]/route");
const orders = await import("@/app/api/orders/[ref]/route");

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const ID = "3f2b8c1e-5d4a-4b6f-9c7e-1a2b3c4d5e6f";
const REF = "SS-7K2M9Q";
const NONE = { askedDate: null, askedTime: null, askedHours: null, askedGuests: null, askedNote: null, askedAt: null };
const row = { id: ID, ref: REF, serviceSlug: "sea", serviceTitle: "Sea", yacht: "", name: "Asha", status: "NEW", date: day("2027-03-10"), time: "16:00", hours: 2, guests: 4, ...NONE };
const other = { date: day("2027-03-10"), time: "17:00", hours: 2 };

const request = (method: string, body?: unknown) =>
  new Request("http://localhost/api", {
    method,
    headers: { "content-type": "application/json", origin: "http://localhost", host: "localhost" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const patch = (body: unknown) => admin.PATCH(request("PATCH", body), { params: Promise.resolve({ id: ID }) });
const mine = { params: Promise.resolve({ ref: REF }) };

beforeEach(() => {
  for (const f of [findMany, findUnique, findFirst, update, alertCancelled, alertChangeAsked]) f.mockReset();
  findMany.mockResolvedValue([]);
  findUnique.mockResolvedValue(row);
  findFirst.mockResolvedValue(row);
});

describe("overlaps", () => {
  const trip = (iso: string, time: string, hours: number) => ({ date: day(iso), time, hours });
  it("sees a trip that runs past midnight", () => {
    expect(overlaps(trip("2027-03-10", "23:00", 4), trip("2027-03-11", "01:00", 1))).toBe(true);
    expect(overlaps(trip("2027-03-10", "10:00", 24), trip("2027-03-11", "09:00", 2))).toBe(true);
  });
  it("lets one trip start as the other ends", () => {
    expect(overlaps(trip("2027-03-10", "23:00", 4), trip("2027-03-11", "03:00", 1))).toBe(false);
    expect(overlaps(trip("2027-03-10", "10:00", 2), trip("2027-03-10", "12:00", 2))).toBe(false);
  });
});

it("reads the time as Dubai's", () => {
  const noon = Date.parse("2027-03-10T08:00:00Z");
  expect(hasPassed("2027-03-10", "11:59", noon)).toBe(true);
  expect(hasPassed("2027-03-10", "12:01", noon)).toBe(false);
});

describe("the crew's changes", () => {
  it("does not take a cancelled booking up again when its hours are gone", async () => {
    findUnique.mockResolvedValue({ ...row, status: "CANCELLED" });
    findMany.mockResolvedValue([other]);
    expect((await patch({ status: "CONFIRMED" })).status).toBe(409);
    expect(update).not.toHaveBeenCalled();
  });
  it("asks again for a trip marked done, since its hours were given back", async () => {
    findUnique.mockResolvedValue({ ...row, status: "DONE" });
    findMany.mockResolvedValue([other]);
    expect((await patch({ status: "CONFIRMED" })).status).toBe(409);
  });
  it("counts only new and confirmed trips as holding the yacht", async () => {
    findUnique.mockResolvedValue({ ...row, status: "CANCELLED" });
    await patch({ status: "CONFIRMED" });
    expect(findMany.mock.calls[0][0].where.status).toEqual({ in: ["NEW", "CONFIRMED"] });
  });
  it("takes it up again when they are free", async () => {
    findUnique.mockResolvedValue({ ...row, status: "CANCELLED" });
    expect((await patch({ status: "CONFIRMED" })).status).toBe(200);
    expect(update.mock.calls[0][0].data).toEqual({ status: "CONFIRMED" });
  });
  it("confirms, finishes and notes without asking about the hours", async () => {
    findMany.mockResolvedValue([other]);
    for (const change of [{ status: "CONFIRMED" }, { status: "DONE" }, { status: "CANCELLED" }, { note: "Paid" }]) expect((await patch(change)).status).toBe(200);
  });
  const asked = { askedDate: day("2027-03-10"), askedTime: "18:00", askedHours: 2, askedGuests: 5, askedNote: "", askedAt: new Date() };
  it("approves a change onto free hours only", async () => {
    findUnique.mockResolvedValue({ ...row, ...asked });
    findMany.mockResolvedValueOnce([other]);
    expect((await patch({ asked: "approve" })).status).toBe(409);
    expect((await patch({ asked: "approve" })).status).toBe(200);
    expect(update.mock.calls[0][0].data).toMatchObject({ time: "18:00", guests: 5, askedAt: null });
  });
  it("declines whatever the hours, and refuses an answer to nothing", async () => {
    expect((await patch({ asked: "decline" })).status).toBe(409);
    findUnique.mockResolvedValue({ ...row, ...asked });
    findMany.mockResolvedValue([other]);
    expect((await patch({ asked: "decline" })).status).toBe(200);
  });
  it("404 for a booking that is gone", async () => {
    findUnique.mockResolvedValue(null);
    expect((await patch({ status: "DONE" })).status).toBe(404);
  });
});

describe("the crew hears of it", () => {
  it("when a trip is cancelled", async () => {
    expect((await orders.POST(request("POST"), mine)).status).toBe(200);
    expect(alertCancelled).toHaveBeenCalledWith(expect.objectContaining({ ref: REF, name: "Asha", date: "2027-03-10" }));
  });
  it("when one not answered yet is deleted, but not one already over", async () => {
    await orders.DELETE(request("DELETE"), mine);
    expect(alertCancelled).toHaveBeenCalledTimes(1);
    findFirst.mockResolvedValue({ ...row, status: "DONE" });
    await orders.DELETE(request("DELETE"), mine);
    expect(alertCancelled).toHaveBeenCalledTimes(1);
  });
  it("when a change is asked for, and never for one that was refused", async () => {
    const date = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const wanted = { date, time: "10:00", hours: 3, guests: 6 };
    findMany.mockResolvedValueOnce([{ date: day(date), time: "11:00", hours: 1 }]);
    expect((await orders.PATCH(request("PATCH", wanted), mine)).status).toBe(409);
    expect(alertChangeAsked).not.toHaveBeenCalled();
    expect((await orders.PATCH(request("PATCH", wanted), mine)).status).toBe(200);
    expect(alertChangeAsked).toHaveBeenCalledWith(expect.objectContaining({ ref: REF }), expect.objectContaining(wanted));
  });
});
