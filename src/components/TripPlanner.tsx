"use client";

import { useMemo, useState } from "react";
import { ChosenBookNow, useChosenHours } from "@/components/BoatChoice";
import ServicePicker, { TripTotal } from "@/components/ServicePicker";
import { hoursLabel } from "@/lib/booking";
import { servicesFor, tripCost, type Package, type PackageService } from "@/lib/categories";
import { LINK } from "@/lib/motion";

// Planning a trip, in the column beside the photos: how long it is, which of the services that length offers are
// wanted, and what it comes to. Every service carries the price the admin gave it (Services page); one with no price
// is included in the trip. The length and the services chosen here open the booking form, where both can be changed.

const Clock = ({ className = "size-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);

type Props = {
  service: { slug: string; title: string };
  yachts: string[];
  chat: string;
  packages: Package[];
  /** the price of the yacht and what it is for ("hour", "day", "trip", "person"); 0: it is not shown */
  price: number;
  priceUnit: string;
  /** the lengths that can be booked when the yacht has no packages */
  lengths: number[];
  /** every service, offered when the yacht has no packages at all */
  services: PackageService[];
  /** how many guests this yacht takes at most, when no boat of its own says it */
  maxGuests?: number;
};

export default function TripPlanner({ service, yachts, chat, packages, price, priceUnit, lengths, services: all = [], maxGuests = 0 }: Props) {
  const [chosenHours, setHours] = useChosenHours();
  const [picked, setPicked] = useState<Record<string, boolean>>({});

  const options = packages.length ? packages.map((p) => p.hours) : lengths;
  const hours = options.includes(chosenHours ?? 0) ? chosenHours! : options[0];
  const services = useMemo(() => servicesFor(packages, hours), [packages, hours]);
  // a service picked for one length that the next one does not offer is left out
  const chosen = useMemo(() => services.filter((s) => picked[s.slug]), [services, picked]);

  const trip = tripCost(price, priceUnit, hours);
  const total = trip + chosen.reduce((sum, s) => sum + s.price, 0);
  const perHour = new Intl.NumberFormat("en-AE").format(price);

  return (
    <div className="mt-6 rounded-2xl border border-(--rule) bg-(--card) p-5 shadow-[0_18px_40px_-28px_rgb(6_34_43/0.5)]">
      <p id="trip-length" className="kicker text-(--accent)">
        Plan your trip
      </p>

      {/* how long the trip is */}
      <div role="radiogroup" aria-labelledby="trip-length" className="mt-3.5 flex flex-wrap gap-2">
        {options.map((h) => {
          const on = h === hours;
          return (
            <button
              key={h}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setHours(h)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[0.9375rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent) ${
                on ? "border-gold bg-gold text-ink" : "border-(--rule) bg-(--bg) hover:border-gold"
              }`}
            >
              <Clock className={`size-4 ${on ? "text-ink" : "text-(--accent)"}`} />
              {hoursLabel(h)}
            </button>
          );
        })}
      </div>

      {/* what that length offers */}
      <div className="mt-4">
        <ServicePicker services={services} picked={picked} onToggle={(slug, on) => setPicked((p) => ({ ...p, [slug]: on }))} />
      </div>

      {(trip > 0 || chosen.length > 0) && (
        <div className="mt-4 border-t border-(--rule) pt-4">
          <TripTotal trip={trip} tripLabel={priceUnit === "hour" ? `${hoursLabel(hours)} × AED ${perHour}` : hoursLabel(hours)} chosen={chosen} total={total} />
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        <ChosenBookNow
          service={service}
          yachts={yachts}
          packages={packages}
          chat={chat}
          services={all}
          price={price}
          priceUnit={priceUnit}
          lengths={lengths}
          maxGuests={maxGuests}
          picked={chosen.map((s) => s.slug)}
        />
        <a href={chat} target="_blank" rel="noopener noreferrer" className={LINK}>
          Ask on WhatsApp
        </a>
      </div>
      <p className="mt-3 text-[0.8125rem] leading-relaxed text-(--mute)">Our captain confirms the time and the final price with you.</p>
    </div>
  );
}
