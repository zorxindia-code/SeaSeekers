"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { dubaiDay, HOURS, hoursLabel, MAX_GUESTS, TERMS_LIST, time24 } from "@/lib/booking";
import { BTN_GOLD, LINK } from "@/lib/motion";
import { toast } from "@/lib/notify";
import CountryCode from "./CountryCode";
import ServicePicker, { TripTotal } from "@/components/ServicePicker";
import { servicesFor, tripCost, type Package, type PackageService } from "@/lib/categories";

type Props = {
  service: { slug: string; title: string };
  /** the yachts to choose from */
  yachts: string[];
  /** how many guests the chosen boat takes; 0 when nobody has filled it in */
  maxGuests?: number;
  /** hour packages: the lengths that can be booked, with their services; any length when there are none */
  packages?: Package[];
  /** the trip length to open with (chosen on the page) */
  hours?: number;
  /** every service, offered when the yacht has no packages at all */
  services?: PackageService[];
  /** the lengths to offer when the yacht has no packages */
  lengths?: number[];
  /** the services already added on the page, by address */
  picked?: string[];
  /** the price of the yacht and what it is for, to work out what the trip comes to */
  price?: number;
  priceUnit?: string;
  /** the plain WhatsApp chat: without JavaScript, and when the booking cannot be kept */
  chat: string;
  /** the yacht already chosen in the form: "Book this boat" */
  chosen?: string;
  /** its id: chosen again after signing in */
  boat?: string;
  className?: string;
  children?: React.ReactNode;
};

const noChanges = () => () => {};
const param = (name: string) => new URLSearchParams(window.location.search).get(name);

/** “Book now”: opens the booking form. What is sent is kept for the studio, and goes on as a WhatsApp chat. */
export default function BookNow({ className = BTN_GOLD, children = "Book now", ...props }: Props) {
/** The chat is open and planning the trip itself: it books it there, so this form stays out of the way */
const chatIsOn = () => {
  const chat = document.getElementById("ss-chat");
  return Boolean(chat && !chat.hasAttribute("inert"));
};

  const [opened, setOpen] = useState<boolean | null>(null);
  // back from signing in with Google: the form opens again by itself (?book=1)
  const asked = useSyncExternalStore(
    noChanges,
    () => param("book") === "1" && !chatIsOn(),
    () => false,
  );
  const open = opened ?? asked;
  const close = () => {
    setOpen(false);
    // a page loaded again, or shared, does not open the form
    const url = new URL(window.location.href);
    if (!url.searchParams.has("book")) return;
    for (const name of ["book", "login"]) url.searchParams.delete(name);
    window.history.replaceState(window.history.state, "", url);
  };
  return (
    <>
      <a
        href={props.chat}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        aria-haspopup="dialog"
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey) return;
          e.preventDefault();
          if (chatIsOn()) return document.getElementById("ss-chat")?.focus();
          setOpen(true);
        }}
      >
        {children}
      </a>
      {open && createPortal(<BookingDialog {...props} onClose={close} />, document.body)}
    </>
  );
}

const INPUT =
  "w-full rounded-xl border border-(--rule) bg-(--card) px-4 py-3 text-base text-(--fg) outline-none transition-[border-color,box-shadow] placeholder:text-(--mute)/70 focus:border-(--accent) focus:shadow-[0_0_0_3px_#1257a833] aria-invalid:border-[#b3261e]";

type Errors = Record<string, string>;

/** A label over its control. `group`: several controls (the time), named by the label instead of wrapped in it. */
function Field({
  label,
  name,
  errors,
  optional,
  wide,
  group,
  children,
}: {
  label: string;
  name: string;
  errors: Errors;
  optional?: boolean;
  wide?: boolean;
  group?: boolean;
  children: React.ReactNode;
}) {
  const Box = group ? "div" : "label";
  return (
    <Box
      className={`block ${wide ? "sm:col-span-2" : ""}`}
      {...(group && { role: "group", "aria-labelledby": `booking-${name}-label` })}
    >
      <span id={`booking-${name}-label`} className="mb-1.5 block text-[0.875rem] font-medium">
        {label}
        {optional && <span className="font-normal text-(--mute)"> (optional)</span>}
      </span>
      {children}
      {errors[name] && (
        <span id={`booking-${name}-error`} className="mt-1.5 block text-[0.8125rem] text-[#b3261e]">
          {errors[name]}
        </span>
      )}
    </Box>
  );
}

type Account = {
  /** booking needs a sign-in with Google */
  login: boolean;
  customer: { name: string; email: string } | null;
};

/** Before the form: "Continue with Google", and WhatsApp for those without an account there */
function SignIn({ chat, href, failed }: { chat: string; href: string; failed: boolean }) {
  return (
    <div className="py-2">
      {failed && (
        <p role="alert" className="mb-5 text-[#b3261e]">
          You are not signed in yet. Please try again, or write to us on WhatsApp.
        </p>
      )}
      <p className="t-lead">Sign in to book.</p>
      <p className="mt-2 text-(--mute)">We use your name and email address only for your bookings.</p>
      <div className="mt-7 flex flex-wrap items-center gap-x-8 gap-y-4">
        <a
          href={href}
          className="inline-flex items-center gap-3 rounded-xl border border-[#747775] bg-white px-5 py-3 font-medium text-[#1f1f1f] transition-colors hover:bg-[#f2f5f8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)"
        >
          <svg aria-hidden viewBox="0 0 48 48" className="size-5">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
          </svg>
          Continue with Google
        </a>
        <a href={chat} target="_blank" rel="noopener noreferrer" className={LINK}>
          Book on WhatsApp
        </a>
      </div>
    </div>
  );
}

function BookingDialog({
  service,
  yachts,
  packages = [],
  hours: asked,
  lengths: offered,
  picked: already = [],
  maxGuests = 0,
  price = 0,
  priceUnit = "hour",
  chat,
  chosen,
  boat,
  onClose,
}: Props & { onClose: () => void }) {
  // the boat holds what it holds: the form never offers a number the server would turn down, and says so at once
  const seats = maxGuests > 0 ? Math.min(maxGuests, MAX_GUESTS) : MAX_GUESTS;
  const [guests, setGuests] = useState(() => Math.min(4, maxGuests > 0 ? Math.min(maxGuests, MAX_GUESTS) : MAX_GUESTS));
  const tooMany = guests > seats;
  const lengths: number[] = packages.length ? packages.map((p) => p.hours) : (offered?.length ? offered : [...HOURS]);
  const [hours, setHours] = useState(() => (asked && lengths.includes(asked) ? asked : lengths.includes(2) ? 2 : lengths[0]));
  // the services the chosen length offers, and which of them are wanted: what was picked on the page, to start with
  const [picked, setPicked] = useState<Record<string, boolean>>(() => Object.fromEntries(already.map((slug) => [slug, true])));
  const services = servicesFor(packages, hours);
  const added = services.filter((s) => picked[s.slug]);
  const trip = tripCost(price, priceUnit, hours);
  const total = trip + added.reduce((sum, s) => sum + s.price, 0);
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ ref: string; whatsapp: string } | null>(null);
  const [days] = useState(() => {
    const now = Date.now();
    return { min: dubaiDay(new Date(now)), max: dubaiDay(new Date(now + 365 * 24 * 60 * 60 * 1000)) };
  });

  // null: not known yet. The server checks it again when the booking is sent.
  const [account, setAccount] = useState<Account | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    fetch("/api/auth/me", { signal: stop.signal })
      .then((r) => (r.ok ? (r.json() as Promise<Account>) : Promise.reject()))
      .then(setAccount)
      // no answer: the form is shown, and sending it tells whether a sign-in is needed
      .catch(() => !stop.signal.aborted && setAccount({ login: false, customer: null }));
    return () => stop.abort();
  }, []);
  const signIn = () => {
    const query = new URLSearchParams({ ...(boat && { boat }), hours: String(hours) });
    return `/api/auth/google?${new URLSearchParams({ next: `${window.location.pathname}?${query}` })}`;
  };
  const signOut = async () => {
    const response = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    if (response?.ok) setAccount({ login: true, customer: null });
    else toast.error("Not signed out", "Please try again.");
  };

  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    const lock = (on: boolean) => {
      document.documentElement.style.overflow = on ? "hidden" : "";
      window.dispatchEvent(new CustomEvent("seaseekers:scroll-lock", { detail: on }));
    };
    lock(true);
    return () => lock(false);
  }, []);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // more guests than the boat has seats: the message beside the field says so, and nothing is sent
    if (tooMany) return;
    const form = e.currentTarget;
    const { phoneCode, phoneNumber, timeHour, timeMinute, timeHalf, ...data } = Object.fromEntries(new FormData(form)) as Record<string, string>;
    // the number with its country code: one written with its own + already (pasted) is kept as it is; the 0 that starts
    // a number dialled at home (050…) is left out after a country code
    const number = phoneNumber.trim();
    data.phone = number.startsWith("+") ? number : `${phoneCode} ${number.replace(/^0+/, "")}`;
    data.time = time24(Number(timeHour), Number(timeMinute), timeHalf === "AM" ? "AM" : "PM");
    // what was added to the trip on the page goes with the booking: the crew sees it on WhatsApp and in the panel
    if (added.length || total > 0) {
      const names = added.map((s) => (s.price ? `${s.title} (AED ${s.price.toLocaleString("en-AE")})` : s.title)).join(", ");
      const lines = [names && `Services: ${names}`, total > 0 && `Total: AED ${total.toLocaleString("en-AE")}`].filter(Boolean);
      data.message = [data.message?.trim(), ...lines].filter(Boolean).join("\n").slice(0, 1000);
    }
    setBusy(true);
    setError("");
    setErrors({});
    // opened now, while the browser still counts it as part of the click; the chat goes into it once the booking is kept
    const tab = window.open("about:blank", "_blank");
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, service: service.slug, hours: Number(data.hours), guests: Number(data.guests) }),
      });
      const json = await response.json().catch(() => null);
      if (response.ok && json?.ref) {
        if (tab && json.whatsapp) {
          tab.opener = null;
          tab.location.href = json.whatsapp;
        } else tab?.close();
        setDone(json);
        // the count beside "My Orders" in the menu counts this one too
        window.dispatchEvent(new CustomEvent("seaseekers:orders-changed"));
        toast.success("Booking received", `Your booking number is ${json.ref}.`);
        return;
      }
      tab?.close();
      if (response.status === 401) {
        setAccount({ login: true, customer: null });
        toast.error("Booking not sent", "Please sign in to book.");
        return;
      }
      const fields: Errors = json?.fields ?? {};
      setErrors(fields);
      // the boat is not a field of the form: say it in words (taken off the website while the page was open)
      setError(fields.yacht ? "This boat cannot be booked any more. Reload the page and choose another one." : (json?.error ?? "The booking could not be sent."));
      toast.error("Booking not sent", Object.keys(fields).length ? "Some fields need another look." : (json?.error ?? "Please try again."));
      // the phone and the time are sent as one each, from two or three controls: the first of them
      const control = (name: string) => form.elements.namedItem(({ phone: "phoneNumber", time: "timeHour" } as Record<string, string>)[name] ?? name);
      const first = Object.keys(fields).find((name) => control(name));
      if (first) (control(first) as HTMLElement).focus();
    } catch {
      tab?.close();
      setError("No connection. Check your internet and try again.");
      toast.error("No connection", "Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  };

  const field = (name: string) => ({
    name,
    "aria-invalid": Boolean(errors[name]),
    "aria-describedby": errors[name] ? `booking-${name}-error` : undefined,
    className: INPUT,
  });

  return (
    <dialog
      ref={ref}
      data-tone="foam"
      data-lenis-prevent
      aria-labelledby="booking-title"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
      className="m-auto max-h-[92svh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-hidden rounded-xl border border-(--rule) bg-foam p-0 text-(--fg) shadow-2xl backdrop:bg-navy-deep/75"
    >
      <div className="flex max-h-[92svh] flex-col">
        <div className="flex items-start justify-between gap-4 bg-navy-deep px-6 py-5 text-white sm:px-8">
          <div>
            <h2 id="booking-title" className="display text-[1.6rem]">
              {done ? "Booking received" : "Book now"}
            </h2>
            <p className="mt-1.5 text-[0.9375rem] text-white/75">{service.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/25 text-xl leading-none transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            ×
          </button>
        </div>

        <div className="overflow-y-auto overscroll-contain px-6 py-6 sm:px-8 sm:py-7">
          {done ? (
            <div role="status">
              <p className="t-lead">
                Thank you. Your booking number is <strong className="whitespace-nowrap font-semibold">{done.ref}</strong>.
              </p>
              <p className="mt-3 text-(--mute)">
                Send us the WhatsApp message to finish: it opens with your details already written. Our captain confirms the time with you there.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-x-8 gap-y-4">
                <a href={done.whatsapp || chat} target="_blank" rel="noopener noreferrer" className={BTN_GOLD}>
                  Open WhatsApp
                </a>
                <button type="button" onClick={onClose} className={LINK}>
                  Close
                </button>
              </div>
            </div>
          ) : !account ? (
            <p role="status" className="py-6 text-(--mute)">
              One moment…
            </p>
          ) : account.login && !account.customer ? (
            <SignIn chat={chat} href={signIn()} failed={param("login") === "failed"} />
          ) : (
            <form onSubmit={submit}>
              {account.customer && (
                <p className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[0.875rem] text-(--mute)">
                  <span className="min-w-0 break-words">Signed in as {account.customer.email}</span>
                  <button type="button" onClick={signOut} disabled={busy} className={LINK}>
                    Sign out
                  </button>
                </p>
              )}
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Full name" name="name" errors={errors} wide>
                  <input {...field("name")} defaultValue={account.customer?.name} autoComplete="name" required maxLength={80} />
                </Field>
                <Field label="Phone / WhatsApp" name="phone" errors={errors} group wide>
                  {/* the country code (with a search) and the number, sent as one: +971 50 123 4567 */}
                  <span className="flex gap-2">
                    <CountryCode name="phoneCode" className="w-[8.5rem]" />
                    <input
                      {...field("phone")}
                      aria-label="Phone number"
                      name="phoneNumber"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel-national"
                      placeholder="50 123 4567"
                      required
                      minLength={6}
                      maxLength={20}
                      className={`${INPUT} min-w-0`}
                    />
                  </span>
                </Field>
                <Field label="Date" name="date" errors={errors}>
                  <input {...field("date")} type="date" min={days.min} max={days.max} required />
                </Field>
                <Field label="Start time" name="time" errors={errors} group>
                  {/* 12-hour time: hour, minutes, AM or PM; sent as 16:30 */}
                  <span className="flex gap-2">
                    <select name="timeHour" defaultValue="4" aria-label="Hour" aria-invalid={Boolean(errors.time)} className={`${INPUT} min-w-0 px-3!`}>
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                    <select name="timeMinute" defaultValue="0" aria-label="Minutes" className={`${INPUT} min-w-0 px-3!`}>
                      {Array.from({ length: 60 }, (_, m) => m).map((m) => (
                        <option key={m} value={m}>
                          :{String(m).padStart(2, "0")}
                        </option>
                      ))}
                    </select>
                    <span role="radiogroup" aria-label="AM or PM" className="flex shrink-0 overflow-hidden rounded-xl border border-(--rule) bg-(--card)">
                      {(["AM", "PM"] as const).map((half) => (
                        <label key={half} className="relative grid cursor-pointer place-items-center px-3 text-[0.9375rem] font-medium transition-colors has-checked:bg-gold has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-(--accent)">
                          <input type="radio" name="timeHalf" value={half} defaultChecked={half === "PM"} className="sr-only" />
                          {half}
                        </label>
                      ))}
                    </span>
                  </span>
                </Field>
                <Field label="Duration" name="hours" errors={errors}>
                  <select {...field("hours")} value={hours} onChange={(e) => setHours(Number(e.target.value))}>
                    {lengths.map((h) => (
                      <option key={h} value={h}>
                        {hoursLabel(h)}
                      </option>
                    ))}
                  </select>
                </Field>
                {/* what that length offers, chosen here: the list changes with the duration above */}
                {services.length > 0 && (
                  <Field label={`Services for ${hoursLabel(hours).toLowerCase()}`} name="services" errors={errors} optional group wide>
                    <ServicePicker
                      key={hours}
                      services={services}
                      picked={picked}
                      onToggle={(slug, on) => setPicked((p) => ({ ...p, [slug]: on }))}
                      inline
                    />
                  </Field>
                )}
                {(trip > 0 || added.length > 0) && (
                  <div className="rounded-xl border border-(--rule) bg-(--card) px-4 py-3 sm:col-span-2">
                    <TripTotal
                      trip={trip}
                      tripLabel={priceUnit === "hour" ? `${hoursLabel(hours)} × AED ${price.toLocaleString("en-AE")}` : hoursLabel(hours)}
                      chosen={added}
                      total={total}
                    />
                  </div>
                )}
                <Field label="Guests" name="guests" errors={errors}>
                  <input
                    {...field("guests")}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={seats}
                    step={1}
                    defaultValue={Math.min(4, seats)}
                    onChange={(e) => setGuests(Number(e.currentTarget.value))}
                    aria-invalid={Boolean(errors.guests) || tooMany}
                    required
                  />
                  {/* said the moment the number is typed, not after the booking is sent */}
                  {tooMany ? (
                    <span role="alert" className="mt-1.5 block text-[0.8125rem] leading-relaxed text-[#b3261e]">
                      This boat has {seats} seats. {guests} guests cannot be booked on it — write to us on WhatsApp and we will see what we can do.
                    </span>
                  ) : (
                    maxGuests > 0 && <span className="mt-1.5 block text-[0.8125rem] text-(--mute)">This boat takes {seats} guests.</span>
                  )}
                </Field>
                {/* the boat is chosen on the page ("Available boats"), not in the form: it goes with the booking */}
                <input type="hidden" name="yacht" value={chosen && yachts.includes(chosen) ? chosen : yachts.length === 1 ? yachts[0] : ""} />
                <Field label="Anything else?" name="message" errors={errors} optional wide>
                  <textarea {...field("message")} rows={3} maxLength={1000} placeholder="Occasion, addons, pickup point…" className={`${INPUT} max-h-80 min-h-24 resize-y`} />
                </Field>
              </div>
              {/* for programs that fill in every field; people do not see it */}
              <div aria-hidden className="absolute -left-[9999px] size-px overflow-hidden">
                <label>
                  Website <input name="website" tabIndex={-1} autoComplete="off" />
                </label>
              </div>
              {error && (
                <p role="alert" className="mt-5 text-[#b3261e]">
                  {error}{" "}
                  <a href={chat} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                    Or write to us on WhatsApp
                  </a>
                </p>
              )}
              {/* what is agreed by booking: said here, before the booking is made, not afterwards */}
              <ul className="mt-6 space-y-1.5 rounded-xl border border-(--rule) bg-(--bg) px-4 py-3 text-[0.8125rem] leading-relaxed text-(--mute)">
                {TERMS_LIST.map((line) => (
                  <li key={line} className="flex gap-2">
                    <span aria-hidden className="mt-[0.45em] size-1 shrink-0 rounded-full bg-(--mute)" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
                <button type="submit" disabled={busy} className={`${BTN_GOLD} disabled:opacity-60`}>
                  {busy ? "Sending…" : "Send booking"}
                </button>
                <p className="max-w-xs text-[0.8125rem] leading-relaxed text-(--mute)">
                  Opens WhatsApp with your details. We use them only to arrange this booking.
                </p>
              </div>
            </form>
          )}
        </div>
      </div>
    </dialog>
  );
}
