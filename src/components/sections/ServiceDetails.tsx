import { priceOf, type Service } from "@/lib/services";

// The facts of a yacht beside its price: its captain, crew, guests and the price of a full day. Whatever was left
// empty is not shown. What it is like, what is on board and its safety equipment are in the tabs under its photos
// (YachtTabs); the routes are kept in the admin but not shown on the page.

type Details = Pick<Service, "guests" | "crew" | "fullDayPrice">;

/** Short facts beside the price: "Captain Ahmed · 2 crew · Up to 15 guests · Full day AED 8,000". `captain`: the name. */
export function ServiceFacts({ service: s, captain }: { service: Details; captain: string }) {
  const day = priceOf({ price: s.fullDayPrice ?? "", priceUnit: "" });
  const facts = [
    captain && { label: "Captain", value: captain },
    s.crew && Number(s.crew) > 0 && { label: "Crew", value: `${s.crew} on board` },
    s.guests && { label: "Guests", value: `Up to ${s.guests}` },
    day && { label: "Full day", value: day.amount },
  ].filter((f): f is { label: string; value: string } => Boolean(f));
  if (!facts.length) return null;
  return (
    <dl className="mt-4 grid grid-cols-2 gap-2.5">
      {facts.map((f) => (
        <div key={f.label} className="tile rounded-xl border border-(--rule) bg-(--card) px-3.5 py-2.5">
          <dt className="text-[0.75rem] uppercase tracking-[0.08em] text-(--mute)">{f.label}</dt>
          <dd className="mt-0.5 font-medium leading-snug">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

