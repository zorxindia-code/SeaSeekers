"use client";

import { useId, useState } from "react";
import { Check } from "@/components/Icons";
import { AmenitySvg } from "@/lib/amenities";

// What a yacht is like, under its photos: About, On board and Safety, one at a time instead of one long column, so
// the page stays short. A part with nothing in it is left out; with only one, its name is still shown above it.

type Amenity = { icon: string; title: string; text: string };

export type YachtTabsProps = {
  title: string;
  /** the paragraphs of the About text */
  about: string[];
  amenities: Amenity[];
  safety: string[];
};

function Points({ items }: { items: string[] }) {
  return (
    <ul className="grid gap-2.5 sm:grid-cols-2">
      {items.map((p, i) => (
        <li key={`${p}-${i}`} className="flex gap-3 leading-snug">
          <Check className="mt-0.5 size-4 shrink-0 text-(--accent)" />
          {p}
        </li>
      ))}
    </ul>
  );
}

export default function YachtTabs({ title, about, amenities, safety }: YachtTabsProps) {
  const id = useId();
  const tabs = [
    about.length && { key: "about", label: `About ${title}`, short: "About" },
    amenities.length && { key: "board", label: "Included on board", short: "On board" },
    safety.length && { key: "safety", label: "Safety on board", short: "Safety" },
  ].filter((t): t is { key: string; label: string; short: string } => Boolean(t));
  const [at, setAt] = useState(0);
  if (!tabs.length) return null;
  const now = tabs[Math.min(at, tabs.length - 1)];

  return (
    <section aria-label={`About ${title}`} className="mt-10 border-t border-(--rule) pt-6">
      <div role="tablist" aria-label={`About ${title}`} className="flex flex-wrap gap-2">
        {tabs.map((t, i) => {
          const on = t.key === now.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`${id}-${t.key}`}
              aria-selected={on}
              aria-controls={`${id}-${t.key}-panel`}
              tabIndex={on ? 0 : -1}
              onClick={() => setAt(i)}
              onKeyDown={(e) => {
                const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
                if (!by) return;
                e.preventDefault();
                const next = (i + by + tabs.length) % tabs.length;
                setAt(next);
                document.getElementById(`${id}-${tabs[next].key}`)?.focus();
              }}
              className={`rounded-xl border px-4 py-2 text-[0.9375rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent) ${
                on ? "border-navy-deep bg-navy-deep text-white" : "border-(--rule) bg-(--card) hover:border-(--accent)/60"
              }`}
            >
              {t.short}
            </button>
          );
        })}
      </div>

      <div id={`${id}-${now.key}-panel`} role="tabpanel" aria-labelledby={`${id}-${now.key}`} tabIndex={-1} className="mt-5 outline-none">
        <h2 className="font-serif text-[1.35rem] leading-tight">{now.label}</h2>
        {now.key === "about" && (
          <div className="mt-3 space-y-3 t-lead text-(--mute)">
            {about.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        )}
        {now.key === "board" && (
          <ul className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {amenities.map((a, i) => (
              <li key={`${a.title}-${i}`} title={a.text || undefined} className="tile flex items-center gap-2.5 rounded-xl border border-(--rule) bg-(--card) p-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gold text-ink">
                  <AmenitySvg icon={a.icon} className="size-5" />
                </span>
                <span className="min-w-0 text-[0.875rem] font-medium leading-snug">{a.title}</span>
              </li>
            ))}
          </ul>
        )}
        {now.key === "safety" && (
          <div className="mt-4">
            <Points items={safety} />
          </div>
        )}
      </div>
    </section>
  );
}
