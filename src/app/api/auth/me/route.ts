import { connection } from "next/server";
import { openRoute } from "@/lib/server/api";
import { getCustomer, googleLogin } from "@/lib/server/customer";

/** For the booking form: is a sign-in needed, and who is signed in */
export const GET = openRoute(async () => {
  await connection(); // the keys are read when asked, not while building
  if (!googleLogin()) return { login: false, customer: null };
  const customer = await getCustomer();
  return { login: true, customer: customer && { name: customer.name, email: customer.email } };
});
