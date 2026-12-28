import { beforeEach, describe, expect, it, vi } from "vitest";

// The booking API with and without the sign-in; everything around it is replaced
const googleLogin = vi.fn();
const getCustomer = vi.fn();
const create = vi.fn();
const findMany = vi.fn();
const lock = vi.fn();
const boats = vi.fn<() => { name: string; seats: number }[]>();
vi.mock("@/lib/server/customer", () => ({ googleLogin: () => googleLogin(), getCustomer: () => getCustomer() }));
vi.mock("@/lib/server/db", () => {
  const booking = { count: async () => 0, findMany: (a: unknown) => findMany(a), create: (a: unknown) => create(a) };
  return { db: { booking, $transaction: (work: (tx: unknown) => unknown) => work({ booking, $executeRaw: () => lock() }) } };
});
vi.mock("@/lib/server/session", () => ({ getRequestUser: vi.fn() }));
vi.mock("@/lib/server/refresh", () => ({ refreshBookings: vi.fn(), refreshStudio: vi.fn() }));
vi.mock("@/lib/server/site", () => ({ publishedSite: async () => ({ content: { business: { name: "Sea Seakers" } } }) }));
vi.mock("@/lib/server/boats", () => ({ bookable: async () => boats() }));
vi.mock("@/lib/services", () => ({ getService: () => ({ title: "Ocean Star" }) }));
vi.mock("@/lib/links", () => ({ whatsapp: () => "https://wa.me/1?x=1" }));
// `after` only has a request to hang work on inside Next.js itself; here the work runs at once
vi.mock("next/server", () => ({ after: (work: () => unknown) => void work() }));
vi.mock("@/lib/server/push", () => ({ alertNewBooking: vi.fn() }));

const { POST } = await import("@/app/api/bookings/route");
const { dubaiDay } = await import("@/lib/booking");

const DAY = 24 * 60 * 60 * 1000;
const TOMORROW = dubaiDay(new Date(Date.now() + DAY)); // never a time that has passed, whenever the tests run

const send = (extra: Record<string, unknown> = {}) =>
  POST(
    new Request("http://localhost/api/bookings", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost", host: "localhost" },
      body: JSON.stringify({
        service: "ocean-star",
        name: "Asha",
        email: "typed@example.com",
        phone: "+971 50 123 4567",
        date: TOMORROW,
        time: "16:00",
        hours: 2,
        guests: 4,
        ...extra,
      }),
    }),
  );

beforeEach(() => {
  googleLogin.mockReset().mockReturnValue(true);
  getCustomer.mockReset().mockResolvedValue(null);
  create.mockReset().mockResolvedValue({ id: "b1", ref: "SS-AAAAAA" });
  boats.mockReset().mockReturnValue([]);
  findMany.mockReset().mockResolvedValue([]);
  lock.mockReset().mockResolvedValue(1);
});

it("401 without a signed-in customer, and nothing is kept", async () => {
  expect((await send()).status).toBe(401);
  expect(create).not.toHaveBeenCalled();
});

it("keeps the customer and the address Google verified", async () => {
  getCustomer.mockResolvedValue({ id: "c1", name: "Asha", email: "asha@example.com" });
  expect((await send()).status).toBe(200);
  expect(create.mock.calls[0][0].data).toMatchObject({ customerId: "c1", email: "asha@example.com" });
});

it("needs no sign-in while Google is not set up", async () => {
  googleLogin.mockReturnValue(false);
  expect((await send()).status).toBe(200);
  expect(create.mock.calls[0][0].data).not.toHaveProperty("customerId");
});

// A boat holds what it holds. One guest over the seats is turned down here, not found out at the marina.
describe("more guests than the boat holds", () => {
  beforeEach(() => {
    googleLogin.mockReturnValue(false);
    boats.mockReturnValue([
      { name: "Ocean Star", seats: 15 },
      { name: "Sea Breeze", seats: 8 },
    ]);
  });

  it("refuses the 16th guest of a 15-seat boat, and keeps nothing", async () => {
    const answer = await send({ yacht: "Ocean Star", guests: 16 });
    expect(answer.status).toBe(422);
    expect((await answer.json()).fields.guests).toBe("Ocean Star takes 15 guests. For more, write to us on WhatsApp.");
    expect(create).not.toHaveBeenCalled();
  });

  it("takes the 15th", async () => {
    expect((await send({ yacht: "Ocean Star", guests: 15 })).status).toBe(200);
    expect(create.mock.calls[0][0].data).toMatchObject({ guests: 15, yacht: "Ocean Star" });
  });

  it("holds each boat to its own seats", async () => {
    expect((await send({ yacht: "Sea Breeze", guests: 9 })).status).toBe(422);
    expect((await send({ yacht: "Sea Breeze", guests: 8 })).status).toBe(200);
  });

  it("with no boat chosen, allows what the roomiest one takes and no more", async () => {
    expect((await send({ guests: 15 })).status).toBe(200);
    expect((await send({ guests: 16 })).status).toBe(422);
  });

  it("refuses nothing while no seats are filled in", async () => {
    boats.mockReturnValue([{ name: "Ocean Star", seats: 0 }]);
    expect((await send({ yacht: "Ocean Star", guests: 40 })).status).toBe(200);
  });
});

describe("hours that cannot be booked", () => {
  beforeEach(() => void googleLogin.mockReturnValue(false));
  const midnight = (iso: string) => new Date(`${iso}T00:00:00Z`);

  it("refuses hours already taken, and looks only once the yacht is held", async () => {
    findMany.mockImplementation(async () => {
      expect(lock).toHaveBeenCalledTimes(1);
      return [{ date: midnight(TOMORROW), time: "17:00", hours: 2 }];
    });
    const answer = await send();
    expect(answer.status).toBe(409);
    expect((await answer.json()).fields.time).toMatch(/Already booked/);
    expect(create).not.toHaveBeenCalled();
  });

  it("refuses the small hours of a trip that left the evening before", async () => {
    findMany.mockResolvedValue([{ date: midnight(dubaiDay(new Date())), time: "23:00", hours: 4 }]);
    expect((await send({ time: "01:00" })).status).toBe(409);
    expect((await send({ time: "03:00" })).status).toBe(200); // she is back by then
  });

  it("refuses a time of today that has passed", async () => {
    vi.useFakeTimers({ now: new Date("2027-03-10T08:00:00Z"), toFake: ["Date"] }); // noon in Dubai
    try {
      const answer = await send({ date: "2027-03-10", time: "09:00" });
      expect(answer.status).toBe(422);
      expect((await answer.json()).fields.time).toMatch(/passed/);
      expect((await send({ date: "2027-03-10", time: "12:30" })).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });
});
