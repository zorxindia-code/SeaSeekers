import { connection } from "next/server";
import { openRoute } from "@/lib/server/api";
import { getCustomer, googleLogin } from "@/lib/server/customer";
import { countOrdersOf } from "@/lib/server/orders";

/** For the booking form: is a sign-in needed, and who is signed in. For the menu: how many bookings they have. */
export const GET = openRoute(async () => {
  await connection(); // the keys are read when asked, not while building
  if (!googleLogin()) return { login: false, customer: null, orders: 0 };
  const customer = await getCustomer();
  if (!customer) return { login: true, customer: null, orders: 0 };
  return { login: true, customer: { name: customer.name, email: customer.email }, orders: await countOrdersOf(customer.id) };
});
