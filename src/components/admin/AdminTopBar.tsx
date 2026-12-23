"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/studio/ui";
import AdminAlerts from "./AdminAlerts";

/** The bar above every admin page: search the bookings, see the new ones, who is signed in */
export default function AdminTopBar({ name, newBookings }: { name: string; newBookings: number }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="flex h-16 items-center gap-3 pl-16 pr-4 text-white sm:pr-6 lg:pl-8 xl:pr-10">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(`/admin/bookings${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`);
        }}
        className="relative w-full max-w-md"
      >
        <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-white/50" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search bookings by name, phone or number…"
          aria-label="Search bookings"
          className="h-10 w-full rounded-[0.7rem] border border-white/10 bg-white/8 pl-10 pr-3 text-[0.875rem] text-white outline-none placeholder:text-white/45 focus:border-gold/70"
        />
      </form>
      <div className="ml-auto flex items-center gap-2 sm:gap-4">
        <Link
          href="/admin/bookings?status=NEW"
          aria-label={`${newBookings} new booking${newBookings === 1 ? "" : "s"}`}
          className="relative grid size-10 place-items-center rounded-full text-white/80 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-gold"
        >
          <Icon name="calendar" className="size-5" />
          {newBookings > 0 && (
            <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[0.6875rem] font-semibold leading-5 text-ink">
              {newBookings > 99 ? "99+" : newBookings}
            </span>
          )}
        </Link>
        {/* the bell: alerts on this device, and installing the panel as an app */}
        <AdminAlerts />
        <span className="flex items-center gap-2.5">
          <span aria-hidden className="grid size-9 place-items-center rounded-full bg-[#0d4a55] text-[0.75rem] font-semibold">
            {initials}
          </span>
          <span className="hidden leading-tight sm:block">
            <span className="block text-[0.8125rem] font-medium">{name}</span>
            <span className="block text-[0.75rem] text-white/55">Admin</span>
          </span>
        </span>
      </div>
    </header>
  );
}
