import { ApiError, body, route } from "@/lib/server/api";
import { EDITORS } from "@/lib/server/boats";
import { CATEGORY_ROW, listCategories, nextCategoryOrder } from "@/lib/server/categories";
import { db } from "@/lib/server/db";
import { log } from "@/lib/server/log";
import { refreshSite } from "@/lib/server/site";
import { categorySchema } from "@/lib/server/validate";

// The services the website shows (name, picture, about; no booking). Each yacht picks one in its form, so everyone
// who edits yachts reads the list; only an admin adds, changes or deletes one.
// GET  /api/studio/categories → CategoryRow[]
// POST /api/studio/categories { title, slug, photo, about } → CategoryRow

export const GET = route(() => listCategories(), { ...EDITORS, changes: false });

export const POST = route(
  async (request, { user }) => {
    const data = await body(request, categorySchema);
    if (await db.category.findUnique({ where: { slug: data.slug }, select: { id: true } }))
      throw new ApiError(409, "That address is taken", { slug: "Another service has this address" });
    const row = await db.category.create({ data: { ...data, sortOrder: await nextCategoryOrder(), updatedBy: user.email }, select: CATEGORY_ROW });
    log.info({ userId: user.id, categoryId: row.id }, "service added");
    refreshSite();
    return row;
  },
  { role: "ADMIN" },
);
