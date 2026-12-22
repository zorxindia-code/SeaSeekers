"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check } from "@/components/Icons";
import type { PackageService } from "@/lib/categories";

// The services a trip can have added to it: what the chosen trip length offers, picked from a list of fixed height.
// Used on the page of a yacht (TripPlanner) and in the booking form, where the length is chosen again.

const aed = new Intl.NumberFormat("en-AE");
export const money = (n: number) => `AED ${aed.format(n)}`;

type Props = {
  /** the services the chosen trip length offers */
  services: PackageService[];
  /** which of them are picked, by address */
  picked: Record<string, boolean>;
  onToggle: (slug: string, on: boolean) => void;
  /** in a dialog the list opens in place, so nothing clips it; on the page it hangs over what follows */
  inline?: boolean;
  /** open as soon as it is shown (the booking form, where the choice is the point) */
  start?: boolean;
};

export default function ServicePicker({ services, picked, onToggle, inline = false, start = false }: Props) {
  const [open, setOpen] = useState(start);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  // the panel closes on a click outside it or on Escape; one that opens in place stays until it is closed
  useEffect(() => {
    if (!open || inline) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open, inline]);

  if (!services.length) return null;
  const chosen = services.filter((s) => picked[s.slug]);
  const free = services.filter((s) => !s.price).length;

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        onClick={() => setOpen((v) => !v)}
        className={`flex w-full items-center gap-3 rounded-xl border bg-(--bg) px-4 py-3 text-left transition-[border-color,box-shadow] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent) ${
          open ? "border-(--accent) shadow-[0_10px_30px_-18px_rgb(0_0_0/0.45)]" : "border-(--rule) hover:border-(--accent)/60"
        }`}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9375rem] font-medium leading-snug">
            {chosen.length ? `${chosen.length} of ${services.length} services added` : "Add services to this trip"}
          </span>
          <span className="mt-0.5 block truncate text-[0.8125rem] leading-snug text-(--mute)">
            {chosen.length ? chosen.map((s) => s.title).join(", ") : `${services.length} with this trip${free ? `, ${free} at no extra cost` : ""}`}
          </span>
        </span>
        <svg aria-hidden viewBox="0 0 24 24" className={`size-5 shrink-0 text-(--mute) transition-transform duration-300 ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          id={`${id}-list`}
          data-lenis-prevent
          className={`scroll-thin max-h-56 overflow-y-auto overscroll-contain rounded-xl border border-(--rule) bg-(--card) p-1.5 ${
            inline ? "mt-2" : "absolute inset-x-0 top-full z-30 mt-2 shadow-[0_18px_40px_-16px_rgb(0_0_0/0.45)]"
          }`}
        >
          <ul>
            {services.map((s) => {
              const on = Boolean(picked[s.slug]);
              return (
                <li key={s.slug}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-xl p-2.5 transition-colors hover:bg-(--accent)/8">
                    <input type="checkbox" checked={on} onChange={(e) => onToggle(s.slug, e.target.checked)} className="sr-only" />
                    <span aria-hidden className={`grid size-5 shrink-0 place-items-center rounded-md border ${on ? "border-(--accent) bg-(--accent) text-(--bg)" : "border-(--rule) bg-(--bg)"}`}>
                      {on && <Check className="size-3.5" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[0.9375rem] font-medium leading-snug">{s.title}</span>
                    <span className={`shrink-0 text-[0.8125rem] font-medium ${s.price ? "text-(--fg)" : "text-(--mute)"}`}>
                      {s.price ? `+ ${money(s.price)}` : "Included"}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** What the trip comes to: its own price, then every service added to it */
export function TripTotal({ trip, tripLabel, chosen, total }: { trip: number; tripLabel: string; chosen: PackageService[]; total: number }) {
  if (trip <= 0 && !chosen.length) return null;
  return (
    <dl aria-live="polite" className="space-y-1.5 text-[0.9375rem]">
      {trip > 0 && (
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-(--mute)">{tripLabel}</dt>
          <dd>{money(trip)}</dd>
        </div>
      )}
      {chosen.map((s) => (
        <div key={s.slug} className="flex items-baseline justify-between gap-4">
          <dt className="min-w-0 truncate text-(--mute)">{s.title}</dt>
          <dd className={s.price ? "" : "text-(--mute)"}>{s.price ? money(s.price) : "Included"}</dd>
        </div>
      ))}
      <div className="flex items-baseline justify-between gap-4 border-t border-(--rule) pt-2.5">
        <dt className="font-medium">Total</dt>
        <dd className="font-serif text-[1.35rem] font-semibold leading-none">{money(total)}</dd>
      </div>
    </dl>
  );
}
