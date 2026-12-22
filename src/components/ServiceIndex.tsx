"use client";

import Link from "next/link";
import { useRef, useState, type CSSProperties } from "react";
import CloudinaryImage from "@/components/CloudinaryImage";
import { Arrow } from "@/components/Icons";

export type IndexItem = {
  slug: string;
  /** the page it opens */
  href: string;
  title: string;
  summary: string;
  /** a price, or nothing */
  meta: string;
  photo: string;
  alt: string;
};

/** The arrows under the list */
const ARROW =
  "group grid size-12 cursor-pointer place-items-center rounded-xl border border-(--accent) text-(--accent) transition-[background-color,color,opacity] duration-300 hover:bg-(--accent) hover:text-(--bg) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent) aria-disabled:pointer-events-none aria-disabled:opacity-40";

/** How many names are shown at a time */
const STEP = 4;

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * The services as a list of large names. On wide screens the one pointed at (or focused) lights up, a line
 * draws itself under it, and its picture wipes in beside the list from the side the pointer came from; on phones and tablets each name has its own picture. Every name is a link to its page.
 * Four are shown at a time: the arrow down puts the next four in their places, the arrow up the ones before (globals.css:
 * .slot). All of them are in the page from the start, for search engines.
 */
export default function ServiceIndex({ items }: { items: IndexItem[] }) {
  const [at, setAt] = useState(0);
  const now = items[at];
  const pictures = useRef<(HTMLDivElement | null)[]>([]);
  const top = useRef(1);
  // the four shown, and the ones they took the place of (none at first)
  const [{ page, was }, setPage] = useState<{ page: number; was: number | null }>({ page: 0, was: null });
  const last = Math.max(0, Math.ceil(items.length / STEP) - 1);
  /** Where the four of a page begin. The last page keeps its own four places, so it shows what is left and no name twice. */
  const first = (p: number) => p * STEP;
  const start = first(page);
  const left = was === null ? -1 : first(was);

  /** Lays the picture of a service over the others. Those below finish their own wipe, so a fast sweep stays smooth. */
  const show = (i: number) => {
    if (i === at) return;
    setAt(i);
    const el = pictures.current[i];
    if (!el) return;
    el.style.zIndex = String(++top.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const down = i > at;
    const img = el.firstElementChild!;
    for (const a of [...el.getAnimations(), ...img.getAnimations()]) a.cancel();
    el.animate({ clipPath: [down ? "inset(100% 0 0 0)" : "inset(0 0 100% 0)", "inset(0)"] }, { duration: 900, easing: EASE });
    img.animate({ transform: [`translateY(${down ? 14 : -14}%) scale(1.3)`, "none"] }, { duration: 1300, easing: EASE });
  };

  const turn = (to: number) => {
    if (to < 0 || to > last) return;
    setPage({ page: to, was: page });
    show(first(to));
  };

  return (
    <div className="container-x grid gap-x-16 lg:grid-cols-12">
      <div className="lg:col-span-7">
      {/* the places stay the same on every page, so a last page with fewer names does not pull the list up */}
      <ul
        data-scene="rise"
        style={{ "--d": was !== null && page < was ? -1 : 1, gridTemplateRows: `repeat(${Math.min(STEP, items.length)}, 1fr)` } as CSSProperties}
        className="slots border-t border-(--rule)"
      >
        {items.map((it, i) => {
          const here = i >= start && i < start + STEP;
          const leaving = !here && left >= 0 && i >= left && i < left + STEP;
          const place = here ? i - start : leaving ? i - left : 0;
          return (
          <li
            key={it.slug}
            data-slot={here ? (was === null ? "still" : page % 2 ? "in-a" : "in-b") : leaving ? "out" : "away"}
            inert={!here}
            style={{ gridRow: place + 1, "--i": place } as CSSProperties}
            className={`relative border-b border-(--rule) after:absolute after:inset-x-0 after:-bottom-px after:hidden after:h-px after:bg-(--accent) after:transition-[scale] after:duration-700 after:ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:after:transition-none lg:after:block ${i === at ? "after:origin-left after:scale-x-100" : "after:origin-right after:scale-x-0"}`}
          >
            <div className="slot">
            <Link
              href={it.href}
              onPointerEnter={() => show(i)}
              onFocus={() => show(i)}
              className={`group/row card-focus flex items-center gap-5 py-4 transition-colors duration-500 lg:py-5 ${i === at ? "" : "lg:text-(--mute)"}`}
            >
              <span className="relative block size-20 shrink-0 overflow-hidden rounded-xl lg:hidden">
                <CloudinaryImage src={it.photo} alt="" fill sizes="5rem" quality={100} className="object-cover" />
              </span>
              <h3 className={`display flex-1 text-[1.2rem] md:text-[clamp(1.75rem,3vw,2.75rem)] leading-tight transition-[translate] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:group-hover/row:translate-x-5 lg:group-focus-visible/row:translate-x-5`}>{it.title}</h3>
              <span
                className={`hidden items-center gap-2 text-[0.9rem] transition-[translate,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:flex ${i === at ? "" : "-translate-x-6 opacity-0"}`}
              >
                View
                <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 12h16m-6-6 6 6-6 6" />
                </svg>
              </span>
            </Link>
            </div>
          </li>
          );
        })}
      </ul>
      {items.length > STEP && (
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => turn(page + 1)} aria-label="View more services" aria-disabled={page === last} className={ARROW}>
            <Arrow className="size-5 rotate-90 transition-[translate] duration-300 group-hover:translate-y-0.5" />
          </button>
          {page > 0 && (
            <button type="button" onClick={() => turn(page - 1)} aria-label="View less, the services before" className={ARROW}>
              <Arrow className="size-5 -rotate-90 transition-[translate] duration-300 group-hover:-translate-y-0.5" />
            </button>
          )}
          <span aria-live="polite" className="ml-3 text-[0.9rem] tabular-nums text-(--mute)">
            {start + 1}–{Math.min(start + STEP, items.length)} of {items.length}
          </span>
        </div>
      )}
      </div>
      <div className="hidden lg:col-span-5 lg:block">
        <div className="sticky top-28">
          <div className="relative isolate aspect-[5/4] overflow-hidden rounded-port bg-(--card)">
            {items.map((it, i) => (
              <div
                key={it.slug}
                ref={(el) => {
                  pictures.current[i] = el;
                }}
                aria-hidden={i !== at}
                className="absolute inset-0 overflow-hidden"
                style={{ zIndex: i === 0 ? 1 : 0 }}
              >
                <CloudinaryImage src={it.photo} alt={it.alt} fill sizes="(min-width: 1024px) 38vw, 1px" quality={100} className="object-cover" />
              </div>
            ))}
          </div>
          <p key={now.slug} className="index-words mt-5 max-w-lg leading-relaxed text-(--mute)">
            {now.summary}
            {now.meta && <span className="mt-1 block text-(--fg)">{now.meta}</span>}
          </p>
        </div>
      </div>
    </div>
  );
}
