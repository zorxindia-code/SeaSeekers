import Link from "next/link";
import { MonthColumns, ServiceBars, TrendChart } from "@/components/admin/Charts";
import { CARD, LINE } from "@/components/studio/styles";
import { Badge, Icon, type IconName } from "@/components/studio/ui";
import { BOAT_STATUS_LABEL, BOAT_STATUSES, type BoatStatus } from "@/lib/boats";
import { STATUS_LABEL } from "@/lib/booking";
import { countBoats } from "@/lib/server/boats";
import { countBookings, latestBookings } from "@/lib/server/bookings";
import { bookingReport } from "@/lib/server/reports";
import { withUser } from "@/lib/server/session";
import { getSections } from "@/lib/server/studio";
import { countActiveUsers } from "@/lib/server/users";

export const instant = false;

/** The colour of each boat status, the same as the badges of the Boats page */
const FLEET_LOOK: Record<BoatStatus, { bar: string }> = {
  AVAILABLE: { bar: "bg-[#2c9a68]" },
  BOOKED: { bar: "bg-[#cf8f10]" },
  MAINTENANCE: { bar: "bg-[#c0532b]" },
  HIDDEN: { bar: "bg-[#9aa8ad]" },
};

/** One card of the report: a title with what it shows, an optional control or link, then the chart */
function Card({ title, info, action, children, className = "" }: { title: string; info: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`${CARD} relative p-5 sm:p-6 ${className}`}>
      <div className="mb-5 flex min-h-8 items-center justify-between gap-4 pr-0">
        <h2 className="flex items-center gap-2 text-[1.0625rem] font-semibold">
          {title}
          <span title={info} aria-label={info} className="grid size-4 cursor-help place-items-center rounded-full border border-(--mute)/50 text-[0.625rem] font-semibold text-(--mute)">
            ?
          </span>
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default async function AdminOverview() {
  const [user, [counts, bookings, sections, users, boats, report]] = await withUser("ADMIN", () =>
    Promise.all([
      countBookings(),
      latestBookings(),
      getSections(),
      countActiveUsers(),
      countBoats().catch(() => []),
      bookingReport(),
    ]),
  );
  const fleet = Object.fromEntries(BOAT_STATUSES.map((s) => [s, boats.find((g) => g.status === s)?._count._all ?? 0])) as Record<BoatStatus, number>;
  const fleetTotal = Object.values(fleet).reduce((a, b) => a + b, 0);
  const stats: { label: string; value: number; icon: IconName; href: string; warn?: boolean }[] = [
    { label: "New bookings", value: counts.NEW, icon: "calendar", href: "/admin/bookings?status=NEW", warn: counts.NEW > 0 },
    { label: "All bookings", value: counts.all, icon: "calendar", href: "/admin/bookings" },
    { label: "Yachts", value: sections["services.items"].value.items.length, icon: "wave", href: "/admin/yachts" },
    { label: "Boats available", value: fleet.AVAILABLE, icon: "boat", href: "/admin/boats?status=AVAILABLE" },
    { label: "Active users", value: users, icon: "users", href: "/admin/users" },
  ];
  const yearTotal = report.thisYear.reduce((n, m) => n + m.count, 0);

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-[clamp(1.9rem,3vw,2.5rem)]">Bookings report</h1>
          <p className="mt-1.5 text-[0.9375rem] text-(--mute)">Welcome, {user.name}. The bookings sent from the website, by service and by month.</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <a href="/api/studio/bookings/export" download className={LINE}>
            <Icon name="down" className="size-4" /> Download report
          </a>
          <Link href="/admin/bookings" className={`${LINE} border-ink!`}>
            View bookings
          </Link>
        </div>
      </div>

      <ul className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        {stats.map((s) => (
          <li key={s.label}>
            <Link href={s.href} className={`${CARD} flex h-full items-center gap-3.5 p-4 transition-colors hover:border-(--accent)`}>
              <span className={`grid size-11 shrink-0 place-items-center rounded-[0.8rem] ${s.warn ? "bg-[#fdefcb] text-[#7a4d00]" : "bg-[#d3e9e7] text-[#08656b]"}`}>
                <Icon name={s.icon} className="size-5" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[0.8125rem] text-(--mute)">{s.label}</span>
                <span className="block text-[1.6rem] font-semibold leading-tight tabular-nums">{s.value}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {/* the fleet at a glance: each status opens its boats */}
      <section className={`${CARD} mb-5 p-5 sm:p-6`} aria-labelledby="fleet-title">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="fleet-title" className="text-[1.0625rem] font-semibold">
            Boats by status <span className="font-normal text-(--mute)">{fleetTotal} in all</span>
          </h2>
          <Link href="/admin/boats" className="text-[0.8125rem] text-(--accent) underline-offset-4 hover:underline">
            Manage boats
          </Link>
        </div>
        {fleetTotal ? (
          <>
            {/* one bar, split by status: the share of the fleet in each */}
            <div className="mb-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
              {BOAT_STATUSES.filter((s) => fleet[s]).map((s) => (
                <span key={s} className={FLEET_LOOK[s].bar} style={{ flexGrow: fleet[s] }} />
              ))}
            </div>
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {BOAT_STATUSES.map((s) => (
                <li key={s}>
                  <Link href={`/admin/boats?status=${s}`} className="flex items-center gap-3 rounded-[0.8rem] border border-(--rule) px-4 py-3 transition-colors hover:border-(--accent)">
                    <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${FLEET_LOOK[s].bar}`} />
                    <span className="min-w-0 flex-1 truncate text-[0.875rem] text-(--mute)">{BOAT_STATUS_LABEL[s]}</span>
                    <span className="text-[1.25rem] font-semibold tabular-nums">{fleet[s]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-(--mute)">
            No boats yet.{" "}
            <Link href="/admin/boats" className="text-(--accent) underline-offset-4 hover:underline">
              Add the first one
            </Link>
          </p>
        )}
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Bookings by service" info="For each service: the share of its bookings that are confirmed or done, against those still new or cancelled.">
          <ServiceBars rows={report.shares} />
        </Card>
        <Card title="Bookings over time" info="Bookings received each month, and how many of them are confirmed or done.">
          <TrendChart points={report.trend} />
        </Card>

        <Card
          title="Top yachts"
          info="The yachts with the most bookings, of all time."
          action={
            <Link href="/admin/yachts" className="text-[0.8125rem] text-(--accent) underline-offset-4 hover:underline">
              Yachts
            </Link>
          }
        >
          {report.shares.length ? (
            <table className="w-full text-left text-[0.9375rem]">
              <thead>
                <tr className="border-b border-(--rule) text-[0.8125rem] text-(--mute)">
                  <th className="pb-2.5 font-medium">Service</th>
                  <th className="pb-2.5 text-right font-medium">Bookings</th>
                  <th className="pb-2.5 text-right font-medium max-sm:hidden">Guests</th>
                  <th className="pb-2.5 text-right font-medium">% of bookings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-(--rule)">
                {report.shares.slice(0, 6).map((s) => (
                  <tr key={s.service}>
                    <td className="max-w-0 truncate py-3 pr-3">{s.service}</td>
                    <td className="py-3 text-right tabular-nums">{s.total}</td>
                    <td className="py-3 text-right tabular-nums max-sm:hidden">{s.guests}</td>
                    <td className="py-3 text-right tabular-nums">{s.share}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="grid h-40 place-items-center text-(--mute)">No bookings yet.</p>
          )}
        </Card>
        <Card
          title={`Bookings by month, ${report.year}`}
          info="Bookings received in each month of this year."
          action={<span className="text-[0.8125rem] text-(--mute)">{yearTotal} this year</span>}
        >
          <MonthColumns months={report.thisYear} />
        </Card>
      </div>

      <section className={`${CARD} mt-5`}>
        <div className="flex items-center justify-between gap-4 border-b border-(--rule) px-5 py-4">
          <h2 className="text-[1.0625rem] font-semibold">Latest bookings</h2>
          <Link href="/admin/bookings" className="text-[0.875rem] text-(--accent) underline-offset-4 hover:underline">
            See all
          </Link>
        </div>
        {bookings.length ? (
          <ul className="divide-y divide-(--rule)">
            {bookings.map((b) => (
              <li key={b.id}>
                <Link
                  href={`/admin/bookings?q=${b.ref}`}
                  className="grid gap-x-6 gap-y-1 px-5 py-3.5 text-[0.9375rem] transition-colors hover:bg-ink/3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_auto] sm:items-center"
                >
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{b.name}</span> <span className="text-(--mute)">{b.phone}</span>
                  </span>
                  <span className="min-w-0 truncate text-(--mute)">
                    {b.service}, {b.when}, {b.guests} guests
                  </span>
                  <Badge tone={b.status === "NEW" ? "warn" : b.status === "CONFIRMED" ? "good" : "calm"}>{STATUS_LABEL[b.status]}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-6 text-(--mute)">No bookings yet.</p>
        )}
      </section>
    </>
  );
}
