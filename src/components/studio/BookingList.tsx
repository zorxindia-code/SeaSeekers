"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { STATUS_LABEL, STATUSES, type BookingStatus } from "@/lib/booking";
import { confirmAction, toast } from "@/lib/notify";
import { send } from "@/lib/studio/client";
import { Icon, ICON_BTN, INPUT, LINE, Note, type IconName } from "./ui";

export type BookingRow = {
  id: string;
  ref: string;
  service: string;
  serviceSlug: string;
  yacht: string;
  name: string;
  email: string;
  phone: string;
  when: string;
  duration: string;
  guests: number;
  message: string;
  status: BookingStatus;
  note: string;
  received: string;
  /** the customer's number, digits only, for a WhatsApp chat */
  chat: string;
  /** the cover of the card: the boat or service booked (the Bookings page adds it) */
  photo?: string;
  /** what the customer has asked the trip to become, while nobody here has answered it yet */
  asked: { when: string; duration: string; guests: number; message: string; at: string } | null;
};

/** The colour of the status on the cover */
const PILL: Record<BookingStatus, string> = {
  NEW: "bg-[#f3b229] text-[#3a2a00]",
  CONFIRMED: "bg-[#2c9a68] text-white",
  DONE: "bg-white/90 text-[#33424f]",
  CANCELLED: "bg-[#a52a2a] text-white",
};

/** A small action: an icon and a word */
const SMALL = "inline-flex items-center gap-1.5 rounded-[0.45rem] border border-(--rule) px-3 py-1.5 text-[0.8125rem] font-medium transition-colors hover:border-(--accent) hover:text-(--accent)";

function Fact({ icon, children }: { icon: IconName; children: React.ReactNode }) {
  return (
    <li className="flex min-w-0 items-start gap-2">
      <Icon name={icon} className="mt-0.5 size-4 shrink-0 text-(--mute)" />
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}

function Booking({ b, onDelete }: { b: BookingRow; onDelete?: (id: string) => void }) {
  const router = useRouter();
  const [note, setNote] = useState(b.note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (method: string, data: unknown, success: string) => {
    setBusy(true);
    const r = await send(method, `/api/studio/bookings/${b.id}`, data);
    setBusy(false);
    const error = r.ok ? "" : (Object.values(r.fields ?? {})[0] ?? r.error);
    setError(error);
    if (!r.ok) return toast.error("Not saved", error);
    toast.success(success);
    router.refresh();
  };

  /** off the list at once; the server is told after, and the list comes back from it if that fails */
  const remove = async () => {
    onDelete?.(b.id);
    const r = await send("DELETE", `/api/studio/bookings/${b.id}`);
    if (r.ok) toast.success(`Booking ${b.ref} taken off the list`);
    else toast.error("Not taken off", r.error);
    router.refresh(); // the counts on the tabs, and the next booking moving up from the next page
  };

  return (
    <li
      id={b.ref}
      className={`flex flex-col overflow-hidden rounded-[1.1rem] border border-(--rule) bg-white shadow-[0_12px_30px_-24px_rgb(23_32_42/0.5)] ${b.status === "CANCELLED" ? "opacity-65" : ""}`}
    >
      {/* the cover: the boat or service booked, with its name and the status */}
      <div className="relative aspect-[16/9] bg-[#0c1a2a]">
        {b.photo && <Image src={b.photo} alt="" fill sizes="(min-width: 1280px) 24rem, (min-width: 768px) 45vw, 100vw" className="object-cover" />}
        <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#0c1a2a]/85 via-[#0c1a2a]/20 to-transparent" />
        <span className={`absolute right-3 top-3 rounded-full px-2.5 py-1 text-[0.75rem] font-semibold ${PILL[b.status]}`}>{STATUS_LABEL[b.status]}</span>
        <div className="absolute inset-x-0 bottom-0 p-4 text-white">
          <p className="truncate font-medium leading-snug">{b.service}</p>
          {b.yacht && <p className="truncate text-[0.8125rem] text-white/80">{b.yacht}</p>}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[1rem] font-semibold">{b.name}</p>
            <p className="mt-0.5 text-[0.75rem] text-(--mute)">
              {b.ref} · {b.received}
            </p>
          </div>
          <select
            aria-label={`Status of ${b.ref}`}
            value={b.status}
            disabled={busy}
            onChange={(e) => run("PATCH", { status: e.target.value }, `${b.ref}: ${STATUS_LABEL[e.target.value as BookingStatus]}`)}
            className={`${INPUT} w-auto! py-1.5! text-[0.8125rem]!`}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>

        <ul className="mt-3 space-y-1.5 text-[0.875rem]">
          <Fact icon="calendar">
            {b.when} <span className="text-(--mute)">· {b.duration}</span>
          </Fact>
          <Fact icon="users">
            {b.guests} {b.guests === 1 ? "guest" : "guests"}
          </Fact>
          <Fact icon="phone">
            {b.phone} {b.email && <span className="block truncate text-(--mute)">{b.email}</span>}
          </Fact>
        </ul>

        {b.message && <p className="mt-3 rounded-[0.6rem] bg-ink/4 px-3 py-2 text-[0.8125rem] leading-relaxed whitespace-pre-line text-(--mute)">{b.message}</p>}

        {/* the customer wants another time. Nothing has moved: this is where it is decided */}
        {b.asked && (
          <div className="mt-3 rounded-[0.6rem] border border-(--accent)/35 bg-(--accent)/8 px-3 py-2.5">
            <p className="text-[0.75rem] font-semibold tracking-wide text-(--accent) uppercase">Change asked for</p>
            <p className="mt-1 text-[0.8125rem] leading-snug">
              {b.asked.when} <span className="text-(--mute)">· {b.asked.duration}</span> · {b.asked.guests} {b.asked.guests === 1 ? "guest" : "guests"}
            </p>
            {b.asked.message && <p className="mt-1 text-[0.8125rem] leading-relaxed whitespace-pre-line text-(--mute)">{b.asked.message}</p>}
            <p className="mt-1 text-[0.75rem] text-(--mute)">Asked {b.asked.at}. The trip above is unchanged.</p>
            <p className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => run("PATCH", { asked: "approve" }, `${b.ref}: the trip is moved`)}
                className={`${SMALL} border-(--accent) text-(--accent)`}
              >
                <Icon name="check" className="size-4" />
                Approve
              </button>
              <button type="button" disabled={busy} onClick={() => run("PATCH", { asked: "decline" }, `${b.ref}: the change is turned down`)} className={SMALL}>
                <Icon name="close" className="size-4" />
                Decline
              </button>
            </p>
          </div>
        )}

        <div className="mt-auto pt-4">
          <div className="flex gap-2">
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={1000}
              placeholder="Note for the client"
              aria-label={`Note for the client, ${b.ref}`}
              className={`${INPUT} py-1.5! text-[0.8125rem]!`}
            />
            {note !== b.note && (
              <button type="button" className={`${LINE} shrink-0 py-1.5! text-[0.8125rem]!`} disabled={busy} onClick={() => run("PATCH", { note }, "Note saved")}>
                Save
              </button>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-(--rule) pt-3">
            <a href={`https://wa.me/${b.chat}`} target="_blank" rel="noopener noreferrer" className={SMALL}>
              WhatsApp
            </a>
            <a href={`tel:${b.phone.replace(/[^\d+]/g, "")}`} className={SMALL}>
              <Icon name="phone" className="size-3.5" /> Call
            </a>
            {b.email && (
              <a href={`mailto:${b.email}?subject=${encodeURIComponent(`Your booking ${b.ref}`)}`} className={SMALL}>
                Email
              </a>
            )}
            <button
              type="button"
              className={`${ICON_BTN} ml-auto text-[#a52a2a]`}
              aria-label={`Take booking ${b.ref} off the list`}
              title="Take off the list"
              disabled={busy}
              onClick={async () =>
                (await confirmAction({
                  title: "Take this booking off the list?",
                  text: `${b.ref} of ${b.name} leaves your list and is marked cancelled. ${b.name} keeps seeing it under My Orders — a booking someone made is not made to disappear on them.`,
                  confirm: "Yes, take it off",
                  danger: true,
                })) && remove()
              }
            >
              <Icon name="trash" className="size-4" />
            </button>
          </div>
          {error && (
            <div className="mt-3">
              <Note text={error} bad />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

export default function BookingList({ rows, onDelete }: { rows: BookingRow[]; onDelete?: (id: string) => void }) {
  return (
    <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map((b) => (
        <Booking key={b.id} b={b} onDelete={onDelete} />
      ))}
    </ul>
  );
}
