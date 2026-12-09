import { ApiError, body, route } from "@/lib/server/api";
import { CAPTAIN_ROW } from "@/lib/server/captains";
import { db } from "@/lib/server/db";
import { log } from "@/lib/server/log";
import { refreshSite } from "@/lib/server/site";
import { captainPatchSchema, uuidSchema } from "@/lib/server/validate";

// One captain: change or delete. The services that picked a deleted one are left with no captain (SET NULL).

const idOf = (id: string) => {
  if (!uuidSchema.safeParse(id).success) throw new ApiError(404, "Not found");
  return id;
};

export const PATCH = route<{ id: string }>(
  async (request, { user, params }) => {
    const id = idOf(params.id);
    const data = await body(request, captainPatchSchema);
    const row = await db.captain.update({ where: { id }, data: { ...data, updatedBy: user.email }, select: CAPTAIN_ROW });
    log.info({ userId: user.id, captainId: id }, "captain changed");
    refreshSite();
    return row;
  },
  { role: "ADMIN" },
);

export const DELETE = route<{ id: string }>(
  async (_request, { user, params }) => {
    const id = idOf(params.id);
    await db.captain.delete({ where: { id }, select: { id: true } });
    log.info({ userId: user.id, captainId: id }, "captain deleted");
    refreshSite();
  },
  { role: "ADMIN" },
);
