"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  canCancelOrder,
  canChangeOrder,
  canDeleteOrder,
  dayLabel,
  dubaiDay,
  HOURS,
  hoursLabel,
  MAX_GUESTS,
  STATUS_LABEL,
  TERMS,
  time24,
  timeLabel,
  type BookingStatus,
} from "@/lib/booking";
import { LINK } from "@/lib/motion";
import { toast } from "@/lib/notify";
import type { Order } from "@/lib/server/orders";

// One booking of one's own, on /orders: what it is, where it stands, and what the person may do with it — ask for
// another day, time, length or number of guests, or take it away. Both ask the API, which checks again that the
// booking is theirs; nothing here is trusted on its own.
//
// A change is asked for, never made here. The trip stays as it was booked while the captain reads the ask, and the
// card says so plainly: the person is not left thinking the new time is settled when it is not.

const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Dubai" });

/** How a booking is going, in the colour of the news it carries */
const TONE: Record<BookingStatus, string> = {
  NEW: "border-(--accent)/30 bg-(--accent)/10 text-(--accent)",
  CONFIRMED: "border-emerald-600/30 bg-emerald-600/10 text-emerald-700",
  DONE: "border-(--rule) bg-(--bg) text-(--mute)",
  CANCELLED: "border-rose-600/30 bg-rose-600/10 text-rose-700",
};

/** What the crew is doing about it, in words, so the colour is not the only thing that says it */
const MEANS: Record<BookingStatus, string> = {
  NEW: "We have it. Our captain will call you to confirm the time and the final price.",
  CONFIRMED: "Confirmed. We will see you on board.",
  DONE: "This trip is over. We hope it was a good one.",
  CANCELLED: "This booking was cancelled. Write to us if that is not right.",
};

const BTN_SMALL =
  "rounded-xl border px-4 py-2 text-[0.875rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent) disabled:opacity-60";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="kicker text-(--mute)">{label}</dt>
      <dd className="mt-1 text-[0.9375rem] font-medium">{children}</dd>
    </div>
  );
}

/** Every box of the change form looks the same: plain, roomy, and lit on the side that has focus. */
const INPUT =
  "w-full rounded-xl border border-(--rule) bg-(--card) px-3.5 py-2.5 text-[0.9375rem] text-(--fg) outline-none transition-[border-color,box-shadow] placeholder:text-(--mute)/70 focus:border-(--accent) focus:shadow-[0_0_0_3px_#1257a833]";

/** A label in plain words over its box: read at a glance, where small spaced capitals are not. */
function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[0.875rem] font-medium">{label}</span>
      {hint && <span className="mt-0.5 block text-[0.8125rem] text-(--mute)">{hint}</span>}
      <span className="mt-1.5 block">{children}</span>
      {error && <span className="mt-1 block text-[0.8125rem] text-rose-700">{error}</span>}
    </label>
  );
}

/** How long the trip runs: one box that opens a short list of a fixed height, scrolled for the rest. Our own
    list, not the browser's — that one runs down the whole screen and is read as a wall of near-same lines. */
function LengthPicker({ value, onChange }: { value: number; onChange: (hours: number) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <input type="hidden" name="hours" value={value} />
      <button
        type="button"
        onClick={() => setOpen((on) => !on)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`${INPUT} flex items-center justify-between gap-2 text-left`}
      >
        <span>{hoursLabel(value)}</span>
        <svg aria-hidden viewBox="0 0 20 20" className={`size-4 shrink-0 text-(--mute) transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="M5 7.5 10 12.5 15 7.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div
          role="listbox"
          aria-label="How long"
          className="absolute z-20 mt-1 max-h-40 w-full overflow-y-auto rounded-xl border border-(--rule) bg-(--card) p-1 shadow-[0_14px_34px_-14px_rgb(6_34_43/0.45)]"
        >
          {HOURS.map((h) => (
            <button
              key={h}
              type="button"
              role="option"
              aria-selected={h === value}
              onClick={() => {
                onChange(h);
                setOpen(false);
              }}
              className={`block w-full rounded-lg px-3 py-2 text-left text-[0.9375rem] transition-colors hover:bg-(--accent)/10 ${
                h === value ? "bg-(--accent)/12 font-medium text-(--accent)" : ""
              }`}
            >
              {hoursLabel(h)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The quarter hours a trip starts on; a booking made on another minute keeps its own. */
const MINUTES = [0, 15, 30, 45];

/**
 * The start time the way it is said here: 4 · :00 · PM. The browser's own time box reads the phone's settings and
 * shows 16:00 to half the world, with no way to ask it for anything else, so the three parts are ours. What goes to
 * the server is unchanged: "16:00", in the hidden box.
 */
function TimePicker({ value, onChange, id }: { value: string; onChange: (time: string) => void; id: string }) {
  const [h24, minute] = value.split(":").map(Number);
  const hour12 = h24 % 12 || 12;
  const half: "AM" | "PM" = h24 < 12 ? "AM" : "PM";
  const minutes = MINUTES.includes(minute) ? MINUTES : [...MINUTES, minute].sort((a, b) => a - b);
  const BOX = `${INPUT} min-w-0 cursor-pointer px-3`;
  return (
    <span className="flex gap-2">
      <input type="hidden" name="time" value={value} />
      <select aria-label="Hour" value={hour12} onChange={(event) => onChange(time24(Number(event.currentTarget.value), minute, half))} className={BOX}>
        {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <select aria-label="Minutes" value={minute} onChange={(event) => onChange(time24(hour12, Number(event.currentTarget.value), half))} className={BOX}>
        {minutes.map((m) => (
          <option key={m} value={m}>
            :{String(m).padStart(2, "0")}
          </option>
        ))}
      </select>
      <span role="radiogroup" aria-label="Morning or afternoon" className="flex shrink-0 overflow-hidden rounded-xl border border-(--rule) bg-(--card)">
        {(["AM", "PM"] as const).map((part) => (
          <label
            key={part}
            className="relative grid cursor-pointer place-items-center px-3.5 text-[0.875rem] font-medium transition-colors has-checked:bg-(--accent) has-checked:text-white has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-(--accent)"
          >
            <input type="radio" name={`half-${id}`} value={part} checked={half === part} onChange={() => onChange(time24(hour12, minute, part))} className="sr-only" />
            {part}
          </label>
        ))}
      </span>
    </span>
  );
}

export default function OrderCard({ order }: { order: Order }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<"delete" | "cancel" | null>(null);
  const waiting = order.asked;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  // today in Dubai, for the earliest day that can be picked. Worked out when the form is opened, not while the page is
  // made: the day is not the same for everyone, so it is nothing a prerendered page may hold.
  const [today, setToday] = useState<string>();
  // the length being asked for, held here because the picker is ours, not a browser dropdown
  const [hours, setHours] = useState(order.hours);
  // a long note is folded down to a few lines until it is asked for in full
  const [wholeNote, setWholeNote] = useState(false);
  // how many guests they are asking for, and how many the boat holds: more than that is refused here and on the server
  const [guests, setGuests] = useState(order.guests);
  // the start time as it is kept ("16:00"); the three boxes above show it as 4 :00 PM
  const [time, setTime] = useState(order.time);
  const seats = order.seats > 0 ? Math.min(order.seats, MAX_GUESTS) : MAX_GUESTS;
  const tooMany = guests > seats;
  // a trip the crew has confirmed is cancelled, not deleted: they are holding the boat for it. A new one needs no
  // "cancel" of its own, because deleting it says the same thing and leaves nothing behind.
  const canChange = canChangeOrder(order.status);
  const canDelete = canDeleteOrder(order.status);
  const canCancel = !canDelete && canCancelOrder(order.status);

  const done = (message: string) => {
    toast.success(message);
    setBusy(false);
    setOpen(false);
    setAsking(null);
    // the count beside "My Orders" in the menu, and the list itself
    window.dispatchEvent(new CustomEvent("seaseekers:orders-changed"));
    router.refresh();
  };

  const failed = async (response: Response) => {
    const answer = (await response.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string> };
    setFields(answer.fields ?? {});
    setError(answer.error ?? "Something went wrong. Please try again.");
    setBusy(false);
  };

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // more guests than the boat has seats: the line under the field says so, and nothing is asked for
    if (tooMany) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setFields({});
    const response = await fetch(`/api/orders/${order.ref}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: String(form.get("date") ?? ""),
        time: String(form.get("time") ?? ""),
        hours: Number(form.get("hours")),
        guests: Number(form.get("guests")),
        message: String(form.get("message") ?? ""),
      }),
    }).catch(() => null);
    if (!response) return void (setError("We could not reach the server. Please try again."), setBusy(false));
    if (!response.ok) return void (await failed(response));
    done("Your request is with the captain. The trip stays as it is until they approve it.");
  }

  /** Taking it away, or calling it off: the same two steps, one asks the API to delete and the other to cancel */
  async function act(what: "delete" | "cancel" | "withdraw") {
    setBusy(true);
    setError("");
    const where = what === "withdraw" ? `/api/orders/${order.ref}/change` : `/api/orders/${order.ref}`;
    const method = what === "cancel" ? "POST" : "DELETE";
    const response = await fetch(where, { method }).catch(() => null);
    if (!response) return void (setError("We could not reach the server. Please try again."), setBusy(false));
    if (!response.ok) return void (await failed(response));
    done(
      what === "delete"
        ? "The booking is gone."
        : what === "withdraw"
          ? "Your request is taken back. The trip stands as it was."
          : "Your trip is cancelled. Our captain will see it.",
    );
  }

  return (
    <li className="rounded-2xl border border-(--rule) bg-(--card) p-5 shadow-[0_18px_40px_-28px_rgb(6_34_43/0.5)] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div>
          <h2 className="font-serif text-[1.25rem] leading-tight">{order.serviceTitle}</h2>
          {order.yacht && <p className="mt-1 text-[0.9375rem] text-(--mute)">{order.yacht}</p>}
        </div>
        <span className={`shrink-0 rounded-full border px-3 py-1 text-[0.8125rem] font-medium ${TONE[order.status]}`}>{STATUS_LABEL[order.status]}</span>
      </div>

      {!open && (
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-(--rule) pt-5 sm:grid-cols-4">
          <Fact label="Date">{dayLabel(order.date)}</Fact>
          <Fact label="Time">{timeLabel(order.time)}</Fact>
          <Fact label="Length">{hoursLabel(order.hours)}</Fact>
          <Fact label="Guests">{order.guests}</Fact>
        </dl>
      )}

      {/* changing it: the same booking, at another time */}
      {open && (
        <form onSubmit={save} className="mt-5 border-t border-(--rule) pt-5">
          {/* what is being done here, in one line, before any box: the form is not left to explain itself.
              Opening it makes the card a good deal taller, so the way back up is at the top of what opened,
              not only at the bottom of it */}
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h3 className="text-[1.0625rem] font-medium">Ask for a different time</h3>
              <p className="mt-1 text-[0.875rem] leading-relaxed text-(--mute)">
                Change what you need below and send it to our captain. Nothing moves until they say yes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close this and leave the booking as it is"
              className="grid size-8 shrink-0 place-items-center rounded-full border border-(--rule) bg-(--bg) text-[1.125rem] leading-none text-(--mute) transition-colors hover:border-(--accent)/60 hover:text-ink"
            >
              <span aria-hidden>&times;</span>
            </button>
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-(--rule) bg-(--bg) px-3.5 py-2.5 text-[0.875rem] text-(--mute)">
            <span className="font-medium text-ink">Booked now</span>
            <span aria-hidden>·</span>
            <span>{dayLabel(order.date)}</span>
            <span aria-hidden>·</span>
            <span>{timeLabel(order.time)}</span>
            <span aria-hidden>·</span>
            <span>{hoursLabel(order.hours)}</span>
            <span aria-hidden>·</span>
            <span>{order.guests} guests</span>
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Which day?" error={fields.date}>
              <input type="date" name="date" defaultValue={order.date} min={today} required className={INPUT} />
            </Field>
            <Field label="What time do you start?" error={fields.time}>
              <TimePicker value={time} onChange={setTime} id={order.ref} />
            </Field>
            <Field label="How long?" error={fields.hours}>
              <LengthPicker value={hours} onChange={setHours} />
            </Field>
            {/* the boat holds what it holds: the form offers no more than there are seats, and says so as it is typed */}
            <Field
              label="How many guests?"
              hint={order.seats > 0 && !tooMany ? `This boat takes ${order.seats} guests.` : undefined}
              error={tooMany ? `This boat has ${order.seats} seats. ${guests} guests cannot be booked on it.` : fields.guests}
            >
              <input
                type="number"
                name="guests"
                defaultValue={order.guests}
                min={1}
                max={seats}
                onChange={(event) => setGuests(Number(event.currentTarget.value))}
                aria-invalid={tooMany || Boolean(fields.guests)}
                required
                className={INPUT}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Anything else?" hint="Occasion, pick-up point, anything our captain should know." error={fields.message}>
                {/* drag the corner to make it taller for a long note, and back down again; it starts at three
                    lines and scrolls, so the card is not stretched by what is already written in it */}
                <textarea
                  name="message"
                  rows={3}
                  defaultValue={order.message}
                  maxLength={1000}
                  placeholder="Occasion, addons, pickup point…"
                  className={`${INPUT} h-24 max-h-80 min-h-24 resize-y overflow-y-auto leading-relaxed`}
                />
              </Field>
            </div>
          </div>
          <p className="mt-4 flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy} className={`${BTN_SMALL} border-gold bg-gold text-ink hover:bg-gold-light`}>
              {busy ? "Sending…" : "Ask for this change"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setError("");
                setFields({});
              }}
              className={`${BTN_SMALL} border-(--rule) bg-(--bg) hover:border-(--accent)/60`}
            >
              Keep it as it is
            </button>
          </p>
          <p className="mt-3 text-[0.8125rem] leading-relaxed text-(--mute)">
            Your trip stays exactly as it is until our captain approves this. {TERMS.change}
          </p>
        </form>
      )}

      {/* the note that came with the booking: two lines of it, and the rest only if it is asked for */}
      {!open && order.message && (
        <div className="mt-4 border-t border-(--rule) pt-4">
          <p className="text-[0.8125rem] font-medium text-(--mute)">You wrote</p>
          <p className={`mt-1 text-[0.9375rem] leading-relaxed whitespace-pre-line text-(--mute) ${wholeNote ? "" : "line-clamp-2"}`}>
            {order.message}
          </p>
          {order.message.length > 110 && (
            <button
              type="button"
              onClick={() => setWholeNote((whole) => !whole)}
              className="mt-1 text-[0.875rem] font-medium text-(--accent) underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)"
            >
              {wholeNote ? "Show less" : "Show more"}
            </button>
          )}
        </div>
      )}

      {!open && waiting && (
        <div className="mt-4 rounded-xl border border-(--accent)/30 bg-(--accent)/8 p-4">
          <p className="text-[0.875rem] font-medium text-(--accent)">Waiting for the captain&rsquo;s approval</p>
          <p className="mt-1.5 text-[0.875rem] leading-relaxed text-(--mute)">
            You have asked for <strong className="font-medium text-ink">{dayLabel(waiting.date)}</strong> at{" "}
            <strong className="font-medium text-ink">{timeLabel(waiting.time)}</strong>, {hoursLabel(waiting.hours).toLowerCase()}, {waiting.guests} guests. The trip
            above is unchanged until they approve it.
          </p>
          <p className="mt-3">
            <button type="button" disabled={busy} onClick={() => act("withdraw")} className={`${BTN_SMALL} border-(--rule) bg-(--bg) hover:border-(--accent)/60`}>
              {busy ? "Working…" : "Take the request back"}
            </button>
          </p>
        </div>
      )}

      {!open && !waiting && <p className="mt-4 text-[0.875rem] leading-relaxed text-(--mute)">{MEANS[order.status]}</p>}

      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-rose-600/30 bg-rose-600/10 px-4 py-3 text-[0.875rem] text-rose-700">
          {error}
        </p>
      )}

      {/* what can be done with it */}
      {!open &&
        (asking ? (
          <div className="mt-5 rounded-xl border border-rose-600/30 bg-rose-600/5 p-4">
            <p className="text-[0.9375rem] leading-snug">
              {asking === "delete"
                ? "Delete this booking? It is taken off our list as well, and this cannot be undone."
                : "Cancel this trip? Our captain is told, and the day is free again. You can book another one any time."}
            </p>
            {/* what cancelling costs, said here rather than afterwards: the advance does not come back */}
            {asking === "cancel" && <p className="mt-2 text-[0.8125rem] leading-relaxed text-(--mute)">{TERMS.refund}</p>}
            <p className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => act(asking)}
                className={`${BTN_SMALL} border-rose-600 bg-rose-600 text-white hover:bg-rose-700`}
              >
                {busy ? "Working…" : asking === "delete" ? "Yes, delete it" : "Yes, cancel it"}
              </button>
              <button type="button" disabled={busy} onClick={() => setAsking(null)} className={`${BTN_SMALL} border-(--rule) bg-(--bg) hover:border-(--accent)/60`}>
                Keep it
              </button>
            </p>
          </div>
        ) : (
          <div className="mt-5 border-t border-(--rule) pt-5">
            <p className="flex flex-wrap items-center gap-3">
              {canChange && !waiting && (
                <button
                  type="button"
                  onClick={() => {
                    setToday(dubaiDay(new Date()));
                    setHours(order.hours);
                    setGuests(order.guests);
                    setTime(order.time);
                    setOpen(true);
                  }}
                  className={`${BTN_SMALL} border-(--rule) bg-(--bg) hover:border-(--accent)/60`}
                >
                  Ask to change the time
                </button>
              )}
              {canCancel && (
                <button type="button" onClick={() => setAsking("cancel")} className={`${BTN_SMALL} border-(--rule) bg-(--bg) text-rose-700 hover:border-rose-600/60`}>
                  Cancel this trip
                </button>
              )}
              {canDelete && (
                <button type="button" onClick={() => setAsking("delete")} className={`${BTN_SMALL} border-(--rule) bg-(--bg) text-rose-700 hover:border-rose-600/60`}>
                  Delete
                </button>
              )}
            </p>
            {!canDelete && (
              <p className="mt-3 text-[0.8125rem] leading-relaxed text-(--mute)">
                A confirmed trip cannot be deleted — our captain is holding the boat for you. Cancel it and it goes off their list.
              </p>
            )}
          </div>
        ))}

      <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-(--rule) pt-4 text-[0.8125rem] text-(--mute)">
        <span>
          Booking <span className="font-medium text-ink">{order.ref}</span>
        </span>
        <span>Made on {when.format(order.madeAt)}</span>
        <Link href={`/yachts/${order.serviceSlug}`} className={LINK}>
          See the yacht
        </Link>
      </p>
    </li>
  );
}
