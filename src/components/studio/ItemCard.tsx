"use client";

import { useState } from "react";

// The small cards of the admin's lists (services, boats, amenities): a cover to click, the name and a few lines, and
// the buttons in a row at the bottom. CARD_GRID puts them side by side, as many as fit (in a window too).

export const CARD_GRID = "grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(15rem,1fr))]";

/** One line of cards along the page, scrolled sideways: the list stays short however many there are. */
export const CARD_ROW =
  "flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:thin] [&>li]:w-[15rem] [&>li]:shrink-0 [&>li]:snap-start";

/** The look of the cards while a list is being read */
export function CardSkeleton({ count = 6, cover = "aspect-[16/10]" }: { count?: number; cover?: string }) {
  return (
    <ul className={CARD_GRID} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="overflow-hidden rounded-[1rem] border border-(--rule) bg-white">
          <span className={`block animate-pulse bg-ink/8 ${cover}`} />
          <span className="block space-y-2 p-3.5">
            <span className="block h-4 w-1/2 animate-pulse rounded bg-ink/8" />
            <span className="block h-3 w-4/5 animate-pulse rounded bg-ink/6" />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ItemCard({
  title,
  onOpen,
  cover,
  coverClass = "aspect-[16/10] bg-ink/8",
  number,
  tags,
  children,
  actions,
  dim,
}: {
  title: string;
  /** opens it to edit: the cover and the name */
  onOpen: () => void;
  cover: React.ReactNode;
  coverClass?: string;
  /** its place in the list, on the cover */
  number?: number;
  /** badges on the cover, top right */
  tags?: React.ReactNode;
  children?: React.ReactNode;
  actions: React.ReactNode;
  dim?: boolean;
}) {
  return (
    <li
      className={`group flex min-w-0 flex-col overflow-hidden rounded-[1rem] border border-(--rule) bg-white transition-shadow hover:shadow-[0_14px_34px_-24px_rgb(23_32_42/0.55)] ${dim ? "opacity-70" : ""}`}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Edit ${title}`}
        className={`relative block w-full overflow-hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--accent) ${coverClass}`}
      >
        {cover}
        {number !== undefined && (
          <span className="absolute left-2.5 top-2.5 grid h-6 min-w-6 place-items-center rounded-full bg-[#0c1a2a]/75 px-1.5 text-[0.75rem] font-medium tabular-nums text-white">
            {number}
          </span>
        )}
        {tags && <span className="absolute right-2.5 top-2.5 flex flex-wrap justify-end gap-1.5">{tags}</span>}
      </button>
      <div className="flex flex-1 flex-col p-3.5">
        <button type="button" onClick={onOpen} className="truncate text-left font-medium leading-snug hover:text-(--accent)">
          {title}
        </button>
        {children}
        <div className="mt-auto pt-3">
          <div className="flex flex-wrap items-center gap-0.5 border-t border-(--rule) pt-2.5">{actions}</div>
        </div>
      </div>
    </li>
  );
}

/** A list shown `per` at a time; the page stays in range when the list gets shorter */
export function usePages<T>(list: T[], per: number) {
  const [wanted, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(list.length / per));
  const page = Math.min(wanted, pages);
  const from = (page - 1) * per;
  return { page, pages, from, rows: list.slice(from, from + per), setPage };
}
