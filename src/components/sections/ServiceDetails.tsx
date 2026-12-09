import { Check } from "@/components/Icons";
import { priceOf, type Service } from "@/lib/services";

// The details of a service as the admin wrote them: guests, captain and crew under the price, then its routes, what can
// be added and the safety equipment in a section of their own. Whatever was left empty is not shown.

type Details = Pick<Service, "guests" | "crew" | "fullDayPrice" | "extras" | "routes" | "safety">;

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
    <dl className="mt-5 grid grid-cols-2 gap-2.5">
      {facts.map((f) => (
        <div key={f.label} className="rounded-[0.9rem] border border-(--rule) bg-white/60 px-3.5 py-2.5">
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

/** Routes, extras and safety: nothing at all when the service has none of them */
export default function ServiceDetails({ service: s }: { service: Details }) {
  const trips = groups(s.routes);
  const extras = (s.extras ?? []).filter((x) => x.title);
  const safety = s.safety ?? [];
  if (!trips.length && !extras.length && !safety.length) return null;
  return (
    <section data-tone="foam" aria-label="Trip details" className="pb-16 md:pb-24">
      <div className="container-x grid gap-x-12 gap-y-12 border-t border-(--rule) pt-12 lg:grid-cols-12">
        {trips.length > 0 && (
          <div className="lg:col-span-7">
            <Block title="Routes">
              <ol className="grid gap-4 sm:grid-cols-2">
                {trips.map((t, i) => (
                  <li key={`${t.title}-${i}`} className="rounded-[1rem] border border-(--rule) bg-white/60 p-4">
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
        )}
        <div className={`space-y-10 ${trips.length ? "lg:col-span-5" : "lg:col-span-12 lg:grid lg:grid-cols-2 lg:gap-12 lg:space-y-0"}`}>
          {extras.length > 0 && (
            <Block title="Extras">
              <ul className="divide-y divide-(--rule) rounded-[1rem] border border-(--rule) bg-white/60">
                {extras.map((x, i) => {
                  const price = priceOf({ price: x.price, priceUnit: "" });
                  return (
                    <li key={`${x.title}-${i}`} className="flex items-baseline justify-between gap-4 px-4 py-3">
                      <span className="leading-snug">{x.title}</span>
                      {price && <span className="shrink-0 font-semibold">{price.amount}</span>}
                    </li>
                  );
                })}
              </ul>
            </Block>
          )}
          {safety.length > 0 && (
            <Block title="Safety on board">
              <ul className="space-y-3">
                {safety.map((p, i) => (
                  <li key={`${p}-${i}`} className="flex gap-3 leading-snug">
                    <Check className="mt-0.5 size-4 shrink-0 text-(--accent)" />
                    {p}
                  </li>
                ))}
              </ul>
            </Block>
          )}
        </div>
      </div>
    </section>
  );
}
