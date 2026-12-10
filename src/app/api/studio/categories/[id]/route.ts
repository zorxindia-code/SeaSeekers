import { ApiError, body, route } from "@/lib/server/api";
import { CATEGORY_ROW } from "@/lib/server/categories";
import { db } from "@/lib/server/db";
import { log } from "@/lib/server/log";
import { refreshSite } from "@/lib/server/site";
import { categoryPatchSchema, uuidSchema } from "@/lib/server/validate";

// One service (table Category): change or delete. The yachts under a deleted one are left under none (SET NULL).

const idOf = (id: string) => {
  if (!uuidSchema.safeParse(id).success) throw new ApiError(404, "Not found");
  return id;
};

export const PATCH = route<{ id: string }>(
  async (request, { user, params }) => {
    const id = idOf(params.id);
    const data = await body(request, categoryPatchSchema);
    if (data.slug && (await db.category.findFirst({ where: { slug: data.slug, id: { not: id } }, select: { id: true } })))
      throw new ApiError(409, "That address is taken", { slug: "Another service has this address" });
    const row = await db.category.update({ where: { id }, data: { ...data, updatedBy: user.email }, select: CATEGORY_ROW });
    log.info({ userId: user.id, categoryId: id }, "service changed");
    refreshSite();
    return row;
  },
  { role: "ADMIN" },
);

export const DELETE = route<{ id: string }>(
  async (_request, { user, params }) => {
    const id = idOf(params.id);
    await db.category.delete({ where: { id }, select: { id: true } });
    log.info({ userId: user.id, categoryId: id }, "service deleted");
    refreshSite();
  },
  { role: "ADMIN" },
);
