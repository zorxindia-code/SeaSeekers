import { connection } from "next/server";
import { googleLogin, googleProfile, readGoogleAnswer, signInCustomer } from "@/lib/server/customer";
import { log } from "@/lib/server/log";

const to = (path: string) => new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });

/** Google leads back here: the customer is signed in, and goes on with the booking where they left it */
export async function GET(request: Request) {
  await connection();
  if (!googleLogin()) return new Response("Not found", { status: 404 });
  const answer = await readGoogleAnswer(request);
  if (!answer) return to("/"); // started in another browser, too long ago, or made up
  const { code, next } = answer;
  const failed = `${next}${next.includes("?") ? "&" : "?"}login=failed`;
  if (!code) return to(failed); // "Cancel" on Google's page
  try {
    const customerId = await signInCustomer(await googleProfile(request, { ...answer, code }));
    log.info({ customerId }, "customer signed in");
    return to(next);
  } catch (error) {
    log.error({ err: error }, "customer sign-in failed");
    return to(failed);
  }
}
