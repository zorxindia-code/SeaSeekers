import { Check } from "@/components/Icons";
import { priceOf, type Service } from "@/lib/services";

// The details of a service as the admin wrote them: guests, captain and crew under the price, the safety equipment above
// the booking button, and the routes in a section of their own. Whatever was left empty is not shown.

type Details = Pick<Service, "guests" | "crew" | "fullDayPrice" | "routes" | "safety">;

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

/** Routes with the same name, one after the other, are choices of one trip */
function groups(routes: Details["routes"]) {
  const out: { title: string; ways: string[][] }[] = [];
  for (const r of routes ?? []) {
    const last = out.at(-1);
    if (last && last.title.trim().toLowerCase() === r.title.trim().toLowerCase()) last.ways.push(r.stops);
    else out.push({ title: r.title, ways: [r.stops] });
  }
  return out;
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="font-serif text-[1.35rem]">{title}</h2>
      <div className="mt-4">{children}</div>
    </div>
  );
}

/** Safety equipment, in the column beside the photos above the booking button: nothing when there is none */
export function ServiceSafety({ service: s }: { service: Details }) {
  const safety = s.safety ?? [];
  if (!safety.length) return null;
  return (
    <div className="mt-5 border-t border-(--rule) pt-5">
      <h2 className="kicker text-(--accent)">Safety on board</h2>
      <ul className="mt-4 space-y-2">
        {safety.map((p, i) => (
          <li key={`${p}-${i}`} className="flex gap-3 leading-snug">
            <Check className="mt-0.5 size-4 shrink-0 text-(--accent)" />
            {p}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Routes: nothing at all when the service has none */
export default function ServiceDetails({ service: s }: { service: Details }) {
  const trips = groups(s.routes);
  if (!trips.length) return null;
  return (
    <section data-tone="foam" aria-label="Trip details" className="pb-16 md:pb-24">
      <div className="container-x border-t border-(--rule) pt-12">
        <Block title="Routes">
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {trips.map((t, i) => (
              <li key={`${t.title}-${i}`} className="tile rounded-xl border border-(--rule) bg-(--card) p-4">
                <p className="kicker text-(--accent)">{t.title}</p>
                {t.ways.map((stops, w) => (
                  <div key={w}>
                    {w > 0 && <p className="my-2.5 text-center text-[0.8125rem] uppercase tracking-[0.12em] text-(--mute)">or</p>}
                    <ol className="mt-3 space-y-1.5 border-l border-(--accent)/40 pl-4">
                      {stops.map((stop, k) => (
                        <li key={k} className="relative text-[0.9375rem] leading-snug before:absolute before:-left-[1.3rem] before:top-[0.45em] before:size-2 before:rounded-full before:bg-(--accent)">
                          {stop}
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </li>
            ))}
          </ol>
        </Block>
      </div>
    </section>
  );
}
