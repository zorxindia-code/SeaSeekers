"use client";

import { useState } from "react";
import { BOAT_STATUS_HINT, BOAT_STATUS_LABEL, BOAT_STATUSES, isOnWebsite, type BoatRow, type BoatStatus } from "@/lib/boats";
import { blankBoat, BoatForm, BoatList, NO_SERVICE, sendBoat, type BoatDraft, type Service } from "./Boats";
import { CARD, Icon, LINE, Note, SQUARE, type IconName } from "./ui";
import { toast } from "@/lib/notify";

// The Boats page.
// - At the top: how many boats are Available, Booked, in Maintenance and Hidden, over every service.
// - "All boats": pick a service (its category), then add, change, order or delete its boats and set their status;
//   or "All": every service's boats, one after another.
// - A status: every boat with that status, grouped by service; changing a status here moves it out of the list.
// Every change is live at once. The same list is in the form of each service.

type View = "ALL" | BoatStatus;

const LOOK: Record<View, { icon: IconName; tone: string }> = {
  ALL: { icon: "boat", tone: "bg-ink/6 text-ink" },
  AVAILABLE: { icon: "check", tone: "bg-[#def3e6] text-[#12633a]" },
  BOOKED: { icon: "calendar", tone: "bg-[#fdefcb] text-[#7a4d00]" },
  MAINTENANCE: { icon: "warn", tone: "bg-[#fbe4dc] text-[#8a3416]" },
  HIDDEN: { icon: "eyeoff", tone: "bg-ink/6 text-(--mute)" },
};

/** The "All" tab: every service's boats, one after another. A service with this address would win. */
const EVERY = "all";

const views = (v: string | undefined): View => (BOAT_STATUSES.includes(v as BoatStatus) ? (v as BoatStatus) : "ALL");

export default function BoatManager({ services: real, initial, start, status }: { services: Service[]; initial: BoatRow[]; start?: string; status?: string }) {
  const [boats, setBoats] = useState(initial);
  // the boats of a deleted service get a tab of their own ("No service") until they are moved
  const services = boats.some((b) => !b.serviceSlug) ? [...real, NO_SERVICE] : real;
  const [current, setCurrent] = useState(services.some((s) => s.slug === start) || start === EVERY ? start! : (services[0]?.slug ?? ""));
  const [view, setView] = useState<View>(views(status));
  // the boat being added from the page's own button; the window asks which service it belongs to
  const [adding, setAdding] = useState<BoatDraft | null>(null);
  const every = current === EVERY && !services.some((s) => s.slug === EVERY);
  const service = every ? services[0] : services.find((s) => s.slug === current);

  /** a reload stays where it was */
  const remember = (next: { service?: string; view?: View }) => {
    const p = new URLSearchParams();
    const v = next.view ?? view;
    if (v !== "ALL") p.set("status", v);
    else p.set("service", next.service ?? current);
    window.history.replaceState(null, "", `?${p}`);
  };
  const pick = (slug: string) => {
    setCurrent(slug);
    setView("ALL");
    remember({ service: slug, view: "ALL" });
  };
  const show = (v: View) => {
    setView(v);
    remember({ view: v });
  };

  /** the window of the page's own button: the boat is added, then it is in the list of the service it was given */
  const addBoat = async (draft: BoatDraft) => {
    const r = await sendBoat(draft);
    if (!r.ok) return r;
    setBoats((all) => [...all, r.data]);
    setAdding(null);
    if (view === "ALL" && !every && r.data.serviceSlug !== current) pick(r.data.serviceSlug);
    toast.success(`“${r.data.name}” added`, isOnWebsite(r.data.status) ? "It is on the website now." : `${BOAT_STATUS_LABEL[r.data.status]}: not shown on the website.`);
    return r;
  };

  if (!service) return <Note text="Add a service first: every boat belongs to one." />;
  const of = (slug: string) => boats.filter((b) => b.serviceSlug === slug);
  const mine = of(current);
  const count = (v: View) => (v === "ALL" ? boats.length : boats.filter((b) => b.status === v).length);

  return (
    <>
      {/* the fleet at a glance: a card per status, over every service */}
      <ul className="mb-7 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {(["ALL", ...BOAT_STATUSES] as View[]).map((v) => {
          const here = v === view;
          return (
            <li key={v}>
              <button
                type="button"
                onClick={() => show(v)}
                aria-pressed={here}
                title={v === "ALL" ? "Every boat, service by service" : BOAT_STATUS_HINT[v]}
                className={`${CARD} flex w-full items-center gap-3 p-4 text-left transition-colors hover:border-(--accent) ${here ? "border-(--accent)! ring-2 ring-(--accent)/25" : ""}`}
              >
                <span className={`grid size-10 shrink-0 place-items-center rounded-[0.7rem] ${LOOK[v].tone}`}>
                  <Icon name={LOOK[v].icon} className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[0.8125rem] text-(--mute)">{v === "ALL" ? "All boats" : BOAT_STATUS_LABEL[v]}</span>
                  <span className="block text-[1.5rem] font-semibold leading-tight tabular-nums">{count(v)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {view === "ALL" ? (
        <>
          {/* the services are the categories */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Services" className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => pick(EVERY)}
              aria-pressed={every}
              className={every ? `${LINE} ${SQUARE} border-(--accent) bg-(--accent)! text-white!` : `${LINE} ${SQUARE}`}
              title={`${boats.filter((b) => isOnWebsite(b.status)).length} of ${boats.length} available`}
            >
              All <span className="opacity-70">{boats.length}</span>
            </button>
            {services.map((s) => {
              const here = !every && s.slug === current;
              const all = of(s.slug);
              return (
                <button
                  key={s.slug}
                  type="button"
                  onClick={() => pick(s.slug)}
                  aria-pressed={here}
                  className={here ? `${LINE} ${SQUARE} border-(--accent) bg-(--accent)! text-white!` : `${LINE} ${SQUARE}`}
                  title={`${all.filter((b) => isOnWebsite(b.status)).length} of ${all.length} available`}
                >
                  {s.title} <span className="opacity-70">{all.length}</span>
                </button>
              );
            })}
          </nav>
          {/* the one way to add a boat: its service is chosen in the window, so it serves every tab */}
          <button type="button" className={`${LINE} ${SQUARE}`} onClick={() => setAdding(blankBoat(every ? "" : service.slug))}>
            <Icon name="plus" className="size-4" /> Add a boat
          </button>
          </div>
          {every ? (
            <EveryService services={services} choices={real} boats={boats} setBoats={setBoats} onOpen={pick} />
          ) : (
            <BoatList
              service={service}
              boats={boats}
              setBoats={setBoats}
              services={real}
              add={false}
              onMoved={pick}
              header={
                <p className="text-[0.9375rem] text-(--mute)">
                  <strong className="font-medium text-ink">{service.title}</strong>: {mine.filter((b) => isOnWebsite(b.status)).length} of {mine.length} on the website
                </p>
              }
            />
          )}
        </>
      ) : (
        <ByStatus key={view} status={view} services={services} choices={real} boats={boats} setBoats={setBoats} onAll={() => show("ALL")} />
      )}
      {adding && (
        <BoatForm
          initial={adding}
          services={services}
          heading="Add a boat"
          onSave={addBoat}
          onClose={() => setAdding(null)}
        />
      )}
    </>
  );
}

/** The "All" tab: the boats of every service that has some, under its name; a click on the name opens its tab */
function EveryService({
  services,
  choices,
  boats,
  setBoats,
  onOpen,
}: {
  services: Service[];
  choices: Service[];
  boats: BoatRow[];
  setBoats: (update: (all: BoatRow[]) => BoatRow[]) => void;
  onOpen: (slug: string) => void;
}) {
  const groups = services.filter((s) => boats.some((b) => b.serviceSlug === s.slug));
  if (!groups.length) return <div className={`${CARD} p-8 text-center text-(--mute)`}>No boats yet. Choose a service above to add its first boat.</div>;
  return (
    <div className="space-y-8">
      {groups.map((s) => {
        const mine = boats.filter((b) => b.serviceSlug === s.slug);
        return (
          <section key={s.slug} aria-label={s.title}>
            <BoatList
              service={s}
              boats={boats}
              setBoats={setBoats}
              services={choices}
              add={false}
              header={
                <p className="text-[0.9375rem] text-(--mute)">
                  <button type="button" onClick={() => onOpen(s.slug)} className="font-medium text-ink underline-offset-4 hover:text-(--accent) hover:underline">
                    {s.title}
                  </button>
                  : {mine.filter((b) => isOnWebsite(b.status)).length} of {mine.length} on the website
                </p>
              }
            />
          </section>
        );
      })}
    </div>
  );
}

/** Every boat with one status, under the service it belongs to */
function ByStatus({
  status,
  services,
  choices,
  boats,
  setBoats,
  onAll,
}: {
  status: BoatStatus;
  services: Service[];
  choices: Service[];
  boats: BoatRow[];
  setBoats: (update: (all: BoatRow[]) => BoatRow[]) => void;
  onAll: () => void;
}) {
  // the services that have such a boat now; the list stays put while a status is changed here
  const [groups] = useState(() => services.filter((s) => boats.some((b) => b.serviceSlug === s.slug && b.status === status)));
  const left = boats.filter((b) => b.status === status).length;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[0.9375rem] text-(--mute)">
          <strong className="font-medium text-ink">{BOAT_STATUS_LABEL[status]}</strong>: {BOAT_STATUS_HINT[status].toLowerCase()}.
        </p>
        <button type="button" className={`${LINE} ${SQUARE}`} onClick={onAll}>
          All boats, by service
        </button>
      </div>
      {groups.length && left ? (
        <div className="space-y-6">
          {groups.map((s) => (
            <section key={s.slug} aria-labelledby={`group-${s.slug || "none"}`}>
              <h2 id={`group-${s.slug || "none"}`} className="mb-2 text-[1rem] font-semibold">
                {s.title} <span className="font-normal text-(--mute)">{boats.filter((b) => b.serviceSlug === s.slug && b.status === status).length}</span>
              </h2>
              <BoatList service={s} boats={boats} setBoats={setBoats} services={choices} only={status} />
            </section>
          ))}
        </div>
      ) : (
        <div className={`${CARD} p-8 text-center text-(--mute)`}>No boats are {BOAT_STATUS_LABEL[status].toLowerCase()} now.</div>
      )}
    </>
  );
}
