"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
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
  timeLabel,
  type BookingStatus,
} from "@/lib/booking";
import { LINK } from "@/lib/motion";
import { toast } from "@/lib/notify";
import type { Order } from "@/lib/server/orders";

// One booking of one's own, on /orders: what it is, where it stands, and the two things the person may do with it —
// change the day, the time, how long and how many, or take it away. Both ask the API, which checks again that the
// booking is theirs; nothing here is trusted on its own.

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
  NEW: "We have it. Our crew will call you to confirm the time and the final price.",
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

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="kicker text-(--mute)">{label}</span>
      <span className="mt-1.5 block">{children}</span>
      {error && <span className="mt-1 block text-[0.8125rem] text-rose-700">{error}</span>}
    </label>
  );
}

export default function OrderCard({ order }: { order: Order }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<"delete" | "cancel" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  // today in Dubai, for the earliest day that can be picked. Worked out when the form is opened, not while the page is
  // made: the day is not the same for everyone, so it is nothing a prerendered page may hold.
  const [today, setToday] = useState<string>();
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
    done("Your booking is changed. Our crew will confirm the new time.");
  }

  /** Taking it away, or calling it off: the same two steps, one asks the API to delete and the other to cancel */
  async function act(what: "delete" | "cancel") {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/orders/${order.ref}`, { method: what === "delete" ? "DELETE" : "POST" }).catch(() => null);
    if (!response) return void (setError("We could not reach the server. Please try again."), setBusy(false));
    if (!response.ok) return void (await failed(response));
    done(what === "delete" ? "The booking is gone." : "Your trip is cancelled. Our crew will see it.");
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
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date" error={fields.date}>
              <input type="date" name="date" defaultValue={order.date} min={today} required />
            </Field>
            <Field label="Time" error={fields.time}>
              <input type="time" name="time" defaultValue={order.time} step={900} required />
            </Field>
            <Field label="Length" error={fields.hours}>
              <select name="hours" defaultValue={order.hours}>
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {hoursLabel(h)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Guests" error={fields.guests}>
              <input type="number" name="guests" defaultValue={order.guests} min={1} max={MAX_GUESTS} required />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Anything else?" error={fields.message}>
                <textarea name="message" rows={3} defaultValue={order.message} maxLength={1000} />
              </Field>
            </div>
          </div>
          <p className="mt-4 flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy} className={`${BTN_SMALL} border-gold bg-gold text-ink hover:bg-gold-light`}>
              {busy ? "Saving…" : "Save the change"}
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
          {order.status === "CONFIRMED" && (
            <p className="mt-3 text-[0.8125rem] leading-relaxed text-(--mute)">
              This trip is confirmed. Changing it puts it back to our crew, who will confirm the new time with you.
            </p>
          )}
        </form>
      )}

      {!open && order.message && (
        <p className="mt-4 border-t border-(--rule) pt-4 text-[0.9375rem] leading-relaxed text-(--mute)">
          <span className="kicker mr-2 text-(--mute)">You wrote</span>
          {order.message}
        </p>
      )}

      {!open && <p className="mt-4 text-[0.875rem] leading-relaxed text-(--mute)">{MEANS[order.status]}</p>}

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
                : "Cancel this trip? Our crew is told, and the day is free again. You can book another one any time."}
            </p>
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
              {canChange && (
                <button
                  type="button"
                  onClick={() => {
                    setToday(dubaiDay(new Date()));
                    setOpen(true);
                  }}
                  className={`${BTN_SMALL} border-(--rule) bg-(--bg) hover:border-(--accent)/60`}
                >
                  Change the time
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
                A confirmed trip cannot be deleted — our crew is holding the boat for you. Cancel it and it goes off their list.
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
