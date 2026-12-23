"use client";

import { useSyncExternalStore } from "react";
import { hoursLine, STATE_LABEL, stateNote, type Availability } from "@/lib/availability";
import { timeLabel } from "@/lib/booking";

// Whether a yacht can go out today, where someone is choosing one: on the list of yachts, on a yacht's own page, and
// in the chat. One answer serves the whole page — the store below asks the server once and hands it to everyone who
// shows it — and it is asked again as soon as a booking is made, so the yacht just taken reads as taken.

type Day = Record<string, Availability>;

let day: Day = {};
let asked: Promise<void> | null = null;
const watchers = new Set<() => void>();
const tell = () => watchers.forEach((w) => w());

async function ask() {
  try {
    const answer = await fetch("/api/availability");
    const body = (await answer.json()) as { yachts?: Day };
    if (!answer.ok || !body.yachts) return;
    day = body.yachts;
    tell();
  } catch {
    // no answer: nothing is claimed either way, and the next page asks again
  }
}

/** Everyone showing a status shares one answer; the first to ask fetches it, the rest wait on the same request. */
function subscribe(onChange: () => void) {
  watchers.add(onChange);
  asked ??= ask();
  // a booking has just been made (the form and the chat both say so): what was free may not be any more
  const again = () => {
    asked = ask();
  };
  window.addEventListener("seaseekers:orders-changed", again);
  return () => {
    watchers.delete(onChange);
    window.removeEventListener("seaseekers:orders-changed", again);
  };
}

/** How this yacht stands today; free while the server has not answered yet */
export function useAvailability(slug: string): Availability {
  return useSyncExternalStore(
    subscribe,
    () => day[slug] ?? FREE,
    () => FREE,
  );
}

const FREE: Availability = { state: "free" };

/** How a yacht stands, read once and not watched: for a line the chat says at the moment a yacht is chosen */
export const readAvailability = (slug: string): Availability => day[slug] ?? FREE;

const TONE: Record<Availability["state"], string> = {
  free: "border-emerald-600/30 bg-emerald-600/10 text-emerald-800",
  held: "border-sky-600/30 bg-sky-600/10 text-sky-800",
  out: "border-amber-600/30 bg-amber-500/15 text-amber-800",
  full: "border-rose-600/30 bg-rose-600/10 text-rose-800",
  off: "border-(--rule) bg-(--bg) text-(--mute)",
};
const DOT: Record<Availability["state"], string> = {
  free: "bg-emerald-600",
  held: "bg-sky-600",
  out: "bg-amber-500",
  full: "bg-rose-600",
  off: "bg-(--mute)",
};

/** "Available today", with the hour she is back when she is out, or the hour asked for while the crew confirms it */
export function statusText({ state, from, until }: Availability) {
  if (state === "out" && until) return `Out until ${timeLabel(until)}`;
  if (state === "held" && from) return `Waiting · ${hoursLine(from, until)}`;
  return STATE_LABEL[state];
}

/** The status of one yacht, as a small chip: a dot, the word, and the whole of it said again for a screen reader */
export default function BoatStatus({ slug, className = "" }: { slug: string; className?: string }) {
  const now = useAvailability(slug);
  return (
    <span
      title={stateNote(now)}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.75rem] font-medium ${TONE[now.state]} ${className}`}
    >
      <span aria-hidden className={`size-1.5 rounded-full ${DOT[now.state]}`} />
      {statusText(now)}
      <span className="sr-only">. {stateNote(now)}</span>
    </span>
  );
}
