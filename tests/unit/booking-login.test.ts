import { beforeEach, expect, it, vi } from "vitest";

// The booking API with and without the sign-in; everything around it is replaced
const googleLogin = vi.fn();
const getCustomer = vi.fn();
const create = vi.fn();
vi.mock("@/lib/server/customer", () => ({ googleLogin: () => googleLogin(), getCustomer: () => getCustomer() }));
vi.mock("@/lib/server/db", () => ({ db: { booking: { count: async () => 0, findMany: async () => [], create: (a: unknown) => create(a) } } }));
vi.mock("@/lib/server/session", () => ({ getRequestUser: vi.fn() }));
vi.mock("@/lib/server/refresh", () => ({ refreshBookings: vi.fn(), refreshStudio: vi.fn() }));
vi.mock("@/lib/server/site", () => ({ publishedSite: async () => ({ content: { business: { name: "Sea Seakers" } } }) }));
vi.mock("@/lib/server/boats", () => ({ bookableNames: async () => [] }));
vi.mock("@/lib/services", () => ({ getService: () => ({ title: "Ocean Star" }) }));
vi.mock("@/lib/links", () => ({ whatsapp: () => "https://wa.me/1?x=1" }));

const { POST } = await import("@/app/api/bookings/route");
const { dubaiDay } = await import("@/lib/booking");

const send = () =>
  POST(
    new Request("http://localhost/api/bookings", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost", host: "localhost" },
      body: JSON.stringify({ service: "ocean-star", name: "Asha", email: "typed@example.com", phone: "+971 50 123 4567", date: dubaiDay(new Date()), time: "16:00", hours: 2, guests: 4 }),
    }),
  );

beforeEach(() => {
  googleLogin.mockReset().mockReturnValue(true);
  getCustomer.mockReset().mockResolvedValue(null);
  create.mockReset().mockResolvedValue({ id: "b1", ref: "SS-AAAAAA" });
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
