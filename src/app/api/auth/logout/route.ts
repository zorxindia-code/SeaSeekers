import { ApiError, openRoute } from "@/lib/server/api";
import { signOutCustomer } from "@/lib/server/customer";
import { sameOrigin } from "@/lib/server/origin";

export const POST = openRoute(async (request) => {
  if (!sameOrigin(request)) throw new ApiError(403, "Not allowed from another site");
  await signOutCustomer();
});
