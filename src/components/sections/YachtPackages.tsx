"use client";

import Link from "next/link";
import { useChosenHours } from "@/components/BoatChoice";
import { Check } from "@/components/Icons";
import { hoursLabel } from "@/lib/booking";
import type { Package } from "@/lib/categories";

const Clock = ({ className = "size-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);

/**
 * A yacht's hour packages: a button for each trip length, and under it the services that length includes. The length
 * chosen here is the one "Book now" opens with. Nothing when the yacht has no packages.
 */
export default function YachtPackages({ packages }: { packages: Package[] }) {
  const [hours, setHours] = useChosenHours();
  if (!packages.length) return null;
  const pack = packages.find((p) => p.hours === hours) ?? packages[0];

  return (
    <div className="mt-5 border-t border-(--rule) pt-5">
      <p id="packages" className="kicker text-(--accent)">
        Choose your trip length
      </p>
      <div role="tablist" aria-labelledby="packages" className="mt-4 flex flex-wrap gap-2">
        {packages.map((p) => {
          const on = p === pack;
          return (
            <button
              key={p.hours}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls="package-panel"
              onClick={() => setHours(p.hours)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[0.9375rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent) ${
                on ? "border-navy-deep bg-navy-deep text-white" : "border-(--rule) bg-white hover:border-navy-deep/40"
              }`}
            >
              <Clock className={`size-4 ${on ? "text-gold" : "text-(--accent)"}`} />
              {hoursLabel(p.hours)}
            </button>
          );
        })}
      </div>

      <div id="package-panel" role="tabpanel" aria-live="polite" className="mt-4 rounded-[1.1rem] border border-(--rule) bg-white p-5 shadow-[0_10px_30px_-20px_rgb(8_19_32/0.35)]">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="font-serif text-[1.35rem] leading-tight">{hoursLabel(pack.hours)} trip</p>
          <p className="text-[0.875rem] text-(--mute)">
            {pack.services.length ? `${pack.services.length} ${pack.services.length === 1 ? "service" : "services"} included` : "Ask us what is included"}
          </p>
        </div>
        {pack.services.length > 0 && (
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {pack.services.map((s) => (
              <li key={s.slug}>
                <Link
                  href={`/services/${s.slug}`}
                  className="flex items-center gap-3 rounded-[0.75rem] bg-foam/70 px-3 py-2.5 text-[0.9375rem] font-medium transition-colors hover:bg-foam"
                >
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#1f7a4d] text-white" aria-hidden>
                    <Check className="size-3.5" />
                  </span>
                  {s.title}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
