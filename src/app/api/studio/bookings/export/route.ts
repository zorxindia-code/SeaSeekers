import { ApiError } from "@/lib/server/api";
import { db } from "@/lib/server/db";
import { log } from "@/lib/server/log";
import { getRequestUser } from "@/lib/server/session";

// Every booking as a CSV file, for "Download report" on the admin's overview. Admins only: names and phone numbers.

/** One cell: quoted, and never read as a formula by a spreadsheet */
const cell = (v: unknown) => {
  const s = String(v ?? "");
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

export async function GET() {
  const user = await getRequestUser("ADMIN");
  if (!user || user.role !== "ADMIN") {
    const e = new ApiError(user ? 403 : 401, user ? "Only an admin can do this" : "Please sign in again");
    return Response.json({ error: e.message }, { status: e.status, headers: { "Cache-Control": "no-store" } });
  }
  const rows = await db.booking.findMany({ where: { hiddenAt: null }, orderBy: { createdAt: "desc" } });
  const head = ["Number", "Received", "Status", "Service", "Yacht", "Name", "Email", "Phone", "Date", "Time", "Hours", "Guests", "Message", "Note"];
  const lines = rows.map((b) =>
    [b.ref, b.createdAt.toISOString(), b.status, b.serviceTitle, b.yacht, b.name, b.email, b.phone, b.date.toISOString().slice(0, 10), b.time, b.hours, b.guests, b.message, b.note]
      .map(cell)
      .join(","),
  );
  log.info({ userId: user.id, rows: rows.length }, "bookings exported");
  const day = new Date().toISOString().slice(0, 10);
  return new Response("\uFEFF" + [head.map(cell).join(","), ...lines].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bookings-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
