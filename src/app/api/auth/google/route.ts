import { connection } from "next/server";
import { googleLogin, startGoogleLogin } from "@/lib/server/customer";

/** "Continue with Google" in the booking form: on to Google's sign-in page. ?next= the page to come back to. */
export async function GET(request: Request) {
  await connection();
  if (!googleLogin()) return new Response("Not found", { status: 404 });
  return new Response(null, { status: 303, headers: { Location: await startGoogleLogin(request), "Cache-Control": "no-store" } });
}
