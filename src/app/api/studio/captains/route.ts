import { body, route } from "@/lib/server/api";
import { EDITORS } from "@/lib/server/boats";
import { CAPTAIN_ROW, listCaptains, nextCaptainOrder } from "@/lib/server/captains";
import { db } from "@/lib/server/db";
import { log } from "@/lib/server/log";
import { refreshSite } from "@/lib/server/site";
import { captainSchema } from "@/lib/server/validate";

// The captains each service can pick from. The list is read by everyone who edits services (the admin and the SEO
// studio both show the form); only an admin adds, changes or deletes one.
// GET  /api/studio/captains → CaptainRow[]
// POST /api/studio/captains { name, phone } → CaptainRow

export const GET = route(() => listCaptains(), { ...EDITORS, changes: false });

export const POST = route(
  async (request, { user }) => {
    const data = await body(request, captainSchema);
    const row = await db.captain.create({ data: { ...data, sortOrder: await nextCaptainOrder(), updatedBy: user.email }, select: CAPTAIN_ROW });
    log.info({ userId: user.id, captainId: row.id }, "captain added");
    refreshSite();
    return row;
  },
  { role: "ADMIN" },
);
