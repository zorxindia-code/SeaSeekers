"use client";

import Image from "next/image";
import { createContext, use, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import BookNow from "@/components/BookNow";
import Gallery from "@/components/Gallery";
import type { PublicBoat } from "@/lib/boats";
import type { Aos } from "@/lib/motion";
import type { Package, PackageService } from "@/lib/categories";

// The page of a service with boats: the visitor chooses a boat, the gallery shows its photos, and "Book now" opens
// with it already chosen. Without boats, everything is as it was: the photos of the service, the yachts to choose from.

/** hours: the trip length chosen in the hour packages (null: none yet), which "Book now" opens with */
type Choice = { boats: PublicBoat[]; chosen: PublicBoat | null; choose: (id: string) => void; hours: number | null; setHours: (h: number) => void };
const Context = createContext<Choice>({ boats: [], chosen: null, choose: () => {}, hours: null, setHours: () => {} });

const aed = new Intl.NumberFormat("en-AE");
const factsOf = (b: PublicBoat) =>
  [b.length, b.capacity ? `Up to ${b.capacity} guests` : "", b.pricePerHour ? `AED ${aed.format(b.pricePerHour)} / hour` : ""].filter(Boolean);

const noChanges = () => () => {};

/** Around the part of the page that follows the chosen boat; the first one is chosen to start with */
export function BoatChoiceProvider({ boats, children }: { boats: PublicBoat[]; children: React.ReactNode }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [hours, setHours] = useState<number | null>(null);
  // from the list of services, a boat may come chosen: ?boat=… (read in the browser, so the page stays prerendered)
  const asked = useSyncExternalStore(
    noChanges,
    () => new URLSearchParams(window.location.search).get("boat"),
    () => null,
  );
  // …and the trip length, after signing in to book: ?hours=…
  const askedHours = useSyncExternalStore(
    noChanges,
    () => Number(new URLSearchParams(window.location.search).get("hours")) || null,
    () => null,
  );
  const id = picked ?? asked;
  const chosen = boats.find((b) => b.id === id) ?? boats[0] ?? null;
  return <Context value={{ boats, chosen, choose: setPicked, hours: hours ?? askedHours, setHours }}>{children}</Context>;
}

/** The gallery: the photos of the chosen boat, or of the service while there is none (or it has no photos) */
export function ChosenGallery({ photos, ...props }: { name: string; photos: string[]; alts: Record<string, string>; aos: Aos; morph?: string; first?: boolean }) {
  const { chosen } = use(Context);
  const shown = chosen?.photos.length ? chosen.photos : photos;
  // a new boat starts at its first photo
  return <Gallery key={chosen?.id ?? "service"} {...props} name={chosen ? `${chosen.name}, ${props.name}` : props.name} photos={shown} />;
}

/** One boat: its photo, name and facts; in the button of the dropdown and in its list */
function BoatRow({ b, on }: { b: PublicBoat; on?: boolean }) {
  return (
    <>
      <span className="relative block h-14 w-20 shrink-0 overflow-hidden rounded-xl bg-navy-deep/10">
        {(b.photos[0] ?? b.photo) && <Image src={b.photos[0] ?? b.photo} alt="" fill sizes="5rem" className="object-cover" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium leading-snug">{b.name}</span>
        <span className="mt-0.5 block text-[0.8125rem] leading-snug text-(--mute)">{factsOf(b).join(" · ") || "Ask us for the details"}</span>
      </span>
      {on !== undefined && (
        <span aria-hidden className={`grid size-5 shrink-0 place-items-center rounded-full ${on ? "bg-(--accent) text-(--bg)" : ""}`}>
          {on && (
            <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          )}
        </span>
      )}
    </>
  );
}

/** "Available boats": a dropdown with the chosen boat; it opens a list of every boat to choose from. Nothing when the service has none. */
export function BoatChooser() {
  const { boats, chosen, choose } = use(Context);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();

  // closed by a click outside
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  if (!boats.length) return null;
  const at = Math.max(0, boats.findIndex((b) => b.id === chosen?.id));
  const show = () => {
    setActive(at);
    setOpen(true);
  };
  const pick = (i: number) => {
    choose(boats[i].id);
    setOpen(false);
    button.current?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (by) {
      e.preventDefault();
      setActive((a) => (a + by + boats.length) % boats.length);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setActive(e.key === "Home" ? 0 : boats.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(active);
    } else if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div className="mt-7">
      <p id={`${id}-label`} className="kicker text-(--accent)">
        Available boats · choose one
      </p>
      <div ref={box} className="relative mt-4">
        <button
          ref={button}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-labelledby={`${id}-label ${id}-button`}
          aria-activedescendant={open ? `${id}-${active}` : undefined}
          id={`${id}-button`}
          onClick={() => (open ? setOpen(false) : show())}
          onKeyDown={onKey}
          className={`flex w-full items-center gap-3 rounded-xl border bg-(--card) p-2.5 text-left transition-[border-color,box-shadow] duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent) ${
            open ? "border-(--accent) shadow-[0_10px_30px_-18px_rgb(0_0_0/0.45)]" : "border-(--rule) hover:border-(--accent)/60"
          }`}
        >
          {chosen && <BoatRow b={chosen} />}
          <svg aria-hidden viewBox="0 0 24 24" className={`mr-1 size-5 shrink-0 text-(--mute) transition-transform duration-300 ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {open && (
          <ul
            id={`${id}-list`}
            role="listbox"
            aria-labelledby={`${id}-label`}
            className="absolute inset-x-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-xl border border-(--rule) bg-(--card) p-1.5 shadow-[0_18px_40px_-16px_rgb(0_0_0/0.45)]"
          >
            {boats.map((b, i) => {
              const on = b.id === chosen?.id;
              return (
                <li
                  key={b.id}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={on}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => pick(i)}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl p-2 ${i === active ? "bg-(--accent)/8" : ""}`}
                >
                  <BoatRow b={b} on={on} />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

/** "Book now" with the chosen boat and trip length already chosen in the form */
export function ChosenBookNow(props: {
  service: { slug: string; title: string };
  yachts: string[];
  packages?: Package[];
  chat: string;
  /** every service, offered when the yacht has no packages at all */
  services?: PackageService[];
  /** the lengths to offer when the yacht has no packages */
  lengths?: number[];
  /** the services already added on the page, by address */
  picked?: string[];
  /** how many guests the yacht page says at most, when no boat says it itself */
  maxGuests?: number;
  /** the price of the yacht and what it is for, to work out what the trip comes to */
  price?: number;
  priceUnit?: string;
}) {
  const { chosen, hours } = use(Context);
  // nothing chosen yet: the length the packages show first, and what the yacht page says about guests
  return (
    <BookNow
      {...props}
      chosen={chosen?.name}
      boat={chosen?.id}
      maxGuests={chosen?.capacity || props.maxGuests || 0}
      hours={hours ?? props.packages?.[0]?.hours}
    />
  );
}

/** The trip length chosen in the hour packages, and how to choose one */
export const useChosenHours = () => {
  const { hours, setHours } = use(Context);
  return [hours, setHours] as const;
};
