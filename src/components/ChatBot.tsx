"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import BoatStatus, { readAvailability, statusText } from "@/components/BoatStatus";
import CloudinaryImage from "@/components/CloudinaryImage";
import { Check } from "@/components/Icons";
import { stateNote } from "@/lib/availability";
import { dayLabel, dubaiDay, endTime, hoursLabel, spanLabel, TERMS_LIST, time24, timeLabel } from "@/lib/booking";
import { servicesFor } from "@/lib/categories";
import { chatNote, guestCounts, lengthsOf, NO_OCCASION, OCCASIONS, offerNow, OTHER_OCCASION, priceNow, totalOf, type ChatData, type ChatPhoto, type ChatYacht } from "@/lib/chat";

// The chat at the right edge of the website: it welcomes a visitor, shows the yachts and what each one costs, works
// out the trip with them and books it. There is no outside service behind it — every answer comes from the yachts and
// the prices the admin keeps (src/lib/chat.ts), handed over with the page, so a step costs nothing and never waits.
// The booking it makes is the website's own (POST /api/bookings): the crew sees it in the admin panel, and the visitor
// is handed the same WhatsApp message the booking form hands over.
//
// It holds what has been said so far, so sending someone to a yacht's photos does not lose the trip they were
// planning: the chat is still there on the page they land on, open at the step they left.

const money = (n: number) => `AED ${n.toLocaleString("en-US")}`;

/** today in Dubai, for the offers; it never changes while the panel is open, so nothing is listened to */
const noChanges = () => () => {};
const dubaiToday = () => dubaiDay(new Date());
/** how long the dots show before an answer: long enough to read as typing, short enough not to wait on */
const BEAT = 700;

/** The countries our guests call from, and what a mobile number looks like in each */
const DIALS = [
  { code: "971", name: "UAE", digits: /^5\d{8}$/, hint: "A UAE mobile: 9 digits beginning with 5" },
  { code: "91", name: "India", digits: /^[6-9]\d{9}$/, hint: "An Indian mobile: 10 digits beginning with 6 to 9" },
  { code: "966", name: "Saudi Arabia", digits: /^5\d{8}$/, hint: "A Saudi mobile: 9 digits beginning with 5" },
  { code: "44", name: "United Kingdom", digits: /^7\d{9}$/, hint: "A UK mobile: 10 digits beginning with 7" },
  { code: "1", name: "USA / Canada", digits: /^\d{10}$/, hint: "10 digits" },
] as const;
/** closed by hand: it stays closed for the rest of the visit */
const SHUT = "ss-chat-closed";
/** the trip being planned, so it survives walking to another page */
const TALK = "ss-chat-talk";
/** they have turned down the offer of help once: the next page asks more briefly */
const PASSED = "ss-chat-passed";

/** How long the page has to itself before the chat opens on its own: enough of the hero to be seen and read first */
const GREET_AFTER = 4000;

/**
 * Reloading the page starts the chat over: this runs once as the page's own script is read, before anything is
 * drawn, and nothing of the old talk is left to pick up. Walking to another page of the website is a fresh page
 * too, so the kind of navigation is what tells them apart: only a reload clears it, and a trip survives the walk.
 */
/** set just before leaving for Google: the talk is kept over that one trip away and back */
const KEEP = "ss-chat-keep";

if (typeof window !== "undefined") {
  const how = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (sessionStorage.getItem(KEEP)) {
    // back from signing in: the page is new, but the trip being booked is the same one
    sessionStorage.removeItem(KEEP);
  } else if (how?.type === "reload") {
    // only a reload starts over; walking to another page of the website carries the trip with it
    for (const key of [TALK, SHUT, PASSED]) sessionStorage.removeItem(key);
  }
}

/** Before the page is drawn in the browser, and a plain effect on the server, where there is no drawing */
const beforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The chat's own dots, while an answer is on its way: the same wait WhatsApp shows */
const Dots = () => (
  <p aria-label="Typing" className="flex w-fit items-center gap-1 rounded-2xl rounded-tl-sm bg-(--bg) px-3.5 py-3">
    {[0, 1, 2].map((i) => (
      <span key={i} className="size-1.5 rounded-full bg-(--mute)" style={{ animation: `ss-dot 1.2s ease-in-out ${i * 160}ms infinite` }} />
    ))}
  </p>
);

type Step = "ask" | "yachts" | "photos" | "hours" | "extras" | "date" | "time" | "guests" | "occasion" | "who" | "done";
/** A line of the talk. A line of the bot's may carry the yacht's photos, shown as cards under it. */
type Said = { from: "bot" | "you"; text: string; photos?: ChatPhoto[] };
/** What the chat held before a move forward, so one step can be taken back and the choice made again */
type Snap = {
  step: Step;
  said: Said[];
  yacht: ChatYacht | null;
  hours: number;
  picked: Record<string, boolean>;
  date: string;
  time: string;
  guests: number;
  occasion: string;
  note: string;
};
type Kept = Omit<Snap, "yacht"> & { slug: string; open: boolean };

const HELLO: Said[] = [
  { from: "bot", text: "Hello, and welcome to Sea Seakers. I am here to help you get out on the water." },
  { from: "bot", text: "Shall I help you book a yacht?" },
];
const HELLO_AGAIN: Said[] = [{ from: "bot", text: "Hello again. Can I help you with anything?" }];

/** The day of the trip can be today or any day within the year, as the booking itself allows */
const dayWindow = () => {
  const now = Date.now();
  return { min: dubaiDay(new Date(now)), max: dubaiDay(new Date(now + 365 * 86_400_000)) };
};


const RobotIcon = ({ className = "size-6" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2.4v2.2" />
    <circle cx="12" cy="1.9" r="1.1" fill="currentColor" stroke="none" />
    <rect x="3.6" y="6.2" width="16.8" height="12.6" rx="4.2" />
    <path d="M1.7 10.6v3.8M22.3 10.6v3.8" />
    <circle cx="9" cy="11.6" r="1.35" fill="currentColor" stroke="none" />
    <circle cx="15" cy="11.6" r="1.35" fill="currentColor" stroke="none" />
    <path d="M9.4 15.4h5.2" />
  </svg>
);

const CalendarIcon = ({ className = "size-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="5" width="18" height="16" rx="3" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </svg>
);

/** One end of the photo row: the round button that slides it that way, there only while there is more that way */
const Arrow = ({ by, show, onClick }: { by: 1 | -1; show: boolean; onClick: () => void }) =>
  show ? (
    <button
      type="button"
      onClick={onClick}
      aria-label={by === 1 ? "More photos" : "Back a photo"}
      className={`absolute top-1/2 z-10 grid size-7 -translate-y-1/2 place-items-center rounded-full border border-(--rule) bg-(--card)/95 text-(--fg) shadow-[0_6px_16px_-8px_rgb(6_34_43/0.6)] backdrop-blur-sm transition-colors hover:border-(--accent) hover:text-(--accent) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent) ${by === 1 ? "right-0.5" : "left-0.5"}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
        <path d={by === 1 ? "m9 6 6 6-6 6" : "m15 6-6 6 6 6"} />
      </svg>
    </button>
  ) : null;

/**
 * The yacht's photos under the line that offers them: a row of cards that runs off the side and is scrolled through,
 * the same on a phone, a tablet and a desktop. A finger or a trackpad slides it; a mouse has the two round buttons at
 * the ends, which appear only while there is more that way. Each card opens the photo large where it is, so nobody is
 * sent off to another page to look at a boat.
 */
function Photos({ photos, onOpen }: { photos: ChatPhoto[]; onOpen: (at: number) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ back: false, on: false });
  /** how much is hidden to either side, which is what says whether an arrow is of any use */
  const readEnds = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const over = el.scrollWidth - el.clientWidth;
    setEnds({ back: el.scrollLeft > 8, on: over > 8 && el.scrollLeft < over - 8 });
  }, []);
  /** the row itself as it is put on the page: it is measured there, where its width is known, and never in render */
  const hold = useCallback(
    (el: HTMLDivElement | null) => {
      strip.current = el;
      readEnds(el);
    },
    [readEnds],
  );

  /** one card and its gap, so an arrow moves the row by what the eye expects */
  const slide = (by: 1 | -1) => strip.current?.scrollBy({ left: by * 120, behavior: "smooth" });

  return (
    <div className="relative">
      <div
        ref={hold}
        onScroll={(e) => readEnds(e.currentTarget)}
        data-lenis-prevent
        className="scroll-thin -mx-0.5 flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-0.5 pb-1 [scrollbar-gutter:stable]"
      >
        {photos.map((p, i) => (
          <button
            key={p.src}
            type="button"
            onClick={() => onOpen(i)}
            aria-label={`See ${p.alt} large`}
            className="relative aspect-[4/3] w-28 shrink-0 snap-start overflow-hidden rounded-xl border border-(--rule) bg-(--bg) transition-[border-color,scale] hover:border-(--accent) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent) active:scale-95"
          >
            <CloudinaryImage src={p.src} alt={p.alt} fill sizes="112px" className="object-cover" />
          </button>
        ))}
      </div>
      <Arrow by={-1} show={ends.back} onClick={() => slide(-1)} />
      <Arrow by={1} show={ends.on} onClick={() => slide(1)} />
      {photos.length > 1 && <p className="mt-0.5 text-[0.6875rem] text-(--mute)">{photos.length} photos — slide across to see them all</p>}
    </div>
  );
}

const Bubble = ({ said, onOpen }: { said: Said; onOpen: (photos: ChatPhoto[], at: number) => void }) =>
  said.from === "bot" ? (
    <div className="max-w-[88%] space-y-2">
      <p className="whitespace-pre-line rounded-2xl rounded-tl-sm bg-(--bg) px-3.5 py-2.5 text-[0.875rem] leading-relaxed">{said.text}</p>
      {said.photos?.length ? <Photos photos={said.photos} onOpen={(at) => onOpen(said.photos!, at)} /> : null}
    </div>
  ) : (
    <p className="ml-auto max-w-[88%] rounded-2xl rounded-tr-sm bg-navy-deep px-3.5 py-2.5 text-[0.875rem] leading-relaxed text-white">{said.text}</p>
  );

/** A round of choices under the talk: one tap each, so nothing has to be typed */
const Choice = ({ onClick, children, on = false }: { onClick: () => void; children: React.ReactNode; on?: boolean }) => (
  <button
    type="button"
    onClick={onClick}
    className={`rounded-xl border px-3 py-2 text-[0.8125rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent) ${
      on ? "border-(--accent) bg-(--accent) text-(--bg)" : "border-(--rule) bg-(--card) hover:border-(--accent)"
    }`}
  >
    {children}
  </button>
);

/** A sentence joined onto another: only its first letter gives way, so the hours in it keep their AM and PM */
const lowerFirst = (line: string) => line.charAt(0).toLowerCase() + line.slice(1);

const FIELD =
  "rounded-xl border border-(--rule) bg-(--card) px-3 py-2 text-[0.875rem] text-(--fg) outline-none transition-[border-color,box-shadow] focus:border-(--accent) focus:shadow-[0_0_0_3px_#1257a833]";

/**
 * A list to choose one thing from, in the chat's own frame rather than the browser's. A long list of what the crew
 * offers would otherwise open as a sheet taller than the chat itself; here it is as tall as a few lines and scrolls,
 * on its own thin bar, the same on a phone, a tablet and a desktop.
 */
function Picker({
  value,
  onPick,
  options,
  label,
  placeholder,
}: {
  value: string;
  onPick: (v: string) => void;
  options: string[];
  label: string;
  /** what stands in the box while nothing is picked, for a question that may be left unanswered */
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), setOpen(false));
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        className={`${FIELD} flex w-full items-center justify-between gap-2 text-left`}
      >
        <span className={`min-w-0 flex-1 truncate ${value ? "font-medium" : "text-(--mute)"}`}>{value || placeholder}</span>
        <svg viewBox="0 0 24 24" aria-hidden className={`size-4 shrink-0 text-(--mute) transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div
          role="listbox"
          aria-label={label}
          data-lenis-prevent
          className="scroll-thin absolute bottom-full left-0 z-10 mb-1.5 max-h-44 w-full overflow-y-auto overscroll-contain rounded-xl border border-(--rule) bg-(--card) p-1 shadow-[0_18px_40px_-20px_rgb(6_34_43/0.55)]"
        >
          {options.map((o) => (
            <button
              key={o}
              type="button"
              role="option"
              aria-selected={o === value}
              onClick={() => {
                onPick(o);
                setOpen(false);
              }}
              className={`block w-full truncate rounded-lg px-2.5 py-2 text-left text-[0.8125rem] transition-colors ${
                o === value ? "bg-(--accent) font-medium text-(--bg)" : "hover:bg-(--accent)/10"
              }`}
            >
              {o}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ChatBot({ data, whatsapp }: { data: ChatData; whatsapp: string }) {
  const [open, setOpen] = useState(false);
  const [onPage, setOnPage] = useState(false);
  const [step, setStep] = useState<Step>("ask");
  const [said, setSaid] = useState<Said[]>(HELLO);
  const [yacht, setYacht] = useState<ChatYacht | null>(null);
  const [hours, setHours] = useState(0);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [hour12, setHour12] = useState(4);
  const [minute, setMinute] = useState(0);
  const [half, setHalf] = useState<"AM" | "PM">("PM");
  const [guests, setGuests] = useState(0);
  const [occasion, setOccasion] = useState(NO_OCCASION);
  const [note, setNote] = useState("");
  /** the photo being looked at large, and the set it belongs to; null while none is open */
  const [shot, setShot] = useState<{ photos: ChatPhoto[]; at: number } | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [dial, setDial] = useState("971");
  const [sending, setSending] = useState(false);
  const [trouble, setTrouble] = useState("");
  const [booked, setBooked] = useState<{ ref: string; whatsapp: string } | null>(null);
  const talk = useRef<HTMLDivElement>(null);
  const [days, setDays] = useState({ min: "", max: "" });
  const [typing, setTyping] = useState(false);
  const [past, setPast] = useState<Snap[]>([]);
  const was = useRef<Snap | null>(null);
  const backing = useRef(false);
  const waits = useRef<ReturnType<typeof setTimeout>[]>([]);

  /** Out of the way, with the trip kept as it stands: the next page picks it up at the same step. */
  const hide = useCallback(() => {
    setOpen(false);
    sessionStorage.setItem(SHUT, "1");
  }, []);

  /** Done with it: the trip is let go, so the chat says hello afresh the next time it is opened. */
  const close = useCallback(() => {
    hide();
    // any line still on its way is called off, so none of it lands on the fresh start
    for (const w of waits.current) clearTimeout(w);
    waits.current = [];
    // going back to the start is not a step taken, so it leaves nothing to go back to
    backing.current = true;
    setTyping(false);
    setPast([]);
    setStep("ask");
    setSaid(sessionStorage.getItem(PASSED) ? HELLO_AGAIN : HELLO);
    setYacht(null);
    setHours(0);
    setPicked({});
    setDate("");
    setTime("");
    setGuests(0);
    setOccasion(NO_OCCASION);
    setNote("");
    setShot(null);
    setName("");
    setPhone("");
    setBooked(null);
    setTrouble("");
  }, [hide]);

  /**
   * On every page: pick the trip up where it was left, or else say hello — briefly, if the offer of help was turned
   * down earlier. It opens itself on the first page of a visit; once closed by hand it stays closed.
   *
   * Back from Google, where the chat sent them, the address carries ?chat=1 — which is how the page knows the chat is
   * the one booking and leaves its own booking form shut — and ?login=failed if the sign-in did not go through.
   * Neither belongs in the address once it is read, so that a reload or a shared link is the plain page; a sign-in
   * that failed leaves the button where it was, to be tried again.
   */
  beforePaint(() => {
    let show: ReturnType<typeof setTimeout> | undefined;
    setDays(dayWindow());
    const url = new URL(window.location.href);
    if (url.searchParams.get("chat") === "1") {
      if (url.searchParams.get("login") === "failed") setTrouble("sign-in");
      for (const name of ["chat", "login"]) url.searchParams.delete(name);
      window.history.replaceState(window.history.state, "", url);
    }
    let kept: Kept | null = null;
    try {
      kept = JSON.parse(sessionStorage.getItem(TALK) ?? "null") as Kept | null;
    } catch {
      kept = null;
    }
    const shut = Boolean(sessionStorage.getItem(SHUT));
    if (kept?.said?.length) {
      // all of this before the new page is drawn, so the chat is simply still there, open at the step it was left at
      setSaid(kept.said);
      setStep(kept.step);
      setYacht(data.yachts.find((y) => y.slug === kept.slug) ?? null);
      setHours(kept.hours);
      setPicked(kept.picked ?? {});
      setDate(kept.date);
      setTime(kept.time);
      setGuests(kept.guests);
      setOccasion(kept.occasion || NO_OCCASION);
      setNote(kept.note ?? "");
      setOnPage(true);
      if (kept.open && !shut) setOpen(true);
    } else {
      if (sessionStorage.getItem(PASSED)) setSaid(HELLO_AGAIN);
      setOnPage(true);
      if (!shut) show = setTimeout(() => setOpen(true), GREET_AFTER);
    }
    return () => {
      if (show) clearTimeout(show);
    };
  }, [data.yachts]);

  /** keep the trip being planned, so the next page carries on from here */
  useEffect(() => {
    if (!onPage) return;
    if (step === "ask" || step === "done") return sessionStorage.removeItem(TALK);
    const kept: Kept = { step, said, slug: yacht?.slug ?? "", hours, picked, date, time, guests, occasion, note, open };
    sessionStorage.setItem(TALK, JSON.stringify(kept));
  }, [onPage, step, said, yacht, hours, picked, date, time, guests, occasion, note, open]);

  // every move forward is remembered, as it was just before it was made
  useEffect(() => {
    const now: Snap = { step, said, yacht, hours, picked, date, time, guests, occasion, note };
    const before = was.current;
    was.current = now;
    if (!before) return;
    if (backing.current) return void (backing.current = false);
    if (before.step !== step) setPast((s) => [...s, before]);
  }, [step, said, yacht, hours, picked, date, time, guests, occasion, note]);

  /** Back one step: the question is asked again, with the answer that was given left behind */
  const goBack = () => {
    const before = past[past.length - 1];
    if (!before) return;
    for (const w of waits.current) clearTimeout(w);
    waits.current = [];
    backing.current = true;
    setTyping(false);
    setPast((s) => s.slice(0, -1));
    setStep(before.step);
    setSaid(before.said);
    setYacht(before.yacht);
    setHours(before.hours);
    setPicked(before.picked);
    setDate(before.date);
    setTime(before.time);
    setGuests(before.guests);
    setOccasion(before.occasion);
    setNote(before.note);
  };

  // the newest line is the one to read
  useEffect(() => {
    talk.current?.scrollTo({ top: talk.current.scrollHeight, behavior: "smooth" });
  }, [said, step, typing]);

  useEffect(() => {
    if (!open) return;
    // with a photo open, Escape closes the photo and leaves the chat where it is
    const key = (e: KeyboardEvent) => e.key === "Escape" && !shot && hide();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open, hide, shot]);

  /** A photo at its largest: Escape puts it away, the arrow keys walk through the rest */
  useEffect(() => {
    if (!shot) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setShot(null);
      const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (by) setShot((s) => s && { ...s, at: (s.at + by + s.photos.length) % s.photos.length });
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [shot]);

  /**
   * What the visitor said goes up at once; what the bot answers comes after a moment of dots, the way a person types.
   * Lines said one after another keep their order: each waits a beat longer than the one before it.
   */
  const say = useCallback((...lines: Said[]) => {
    const mine = lines.filter((l) => l.from === "you");
    const theirs = lines.filter((l) => l.from === "bot");
    if (mine.length) setSaid((s) => [...s, ...mine]);
    if (!theirs.length) return;
    setTyping(true);
    waits.current.push(
      setTimeout(() => {
        setSaid((s) => [...s, ...theirs]);
        setTyping(false);
      }, BEAT),
    );
  }, []);

  /** Nothing of this trip is kept: the chat is back to its first question, as if it had just been opened */
  const startOver = useCallback(() => {
    for (const w of waits.current) clearTimeout(w);
    waits.current = [];
    sessionStorage.removeItem(TALK);
    sessionStorage.removeItem(PASSED);
    setTyping(false);
    setPast([]);
    setStep("ask");
    setSaid(HELLO);
    setYacht(null);
    setHours(0);
    setPicked({});
    setDate("");
    setTime("");
    setGuests(0);
    setOccasion(NO_OCCASION);
    setNote("");
    setShot(null);
    setName("");
    setPhone("");
    setTrouble("");
    setBooked(null);
    setSending(false);
  }, []);

  // nothing is left waiting to be said once the chat is gone from the page
  useEffect(() => () => waits.current.forEach(clearTimeout), []);

  const offered = useMemo(() => (yacht ? servicesFor(yacht.packages, hours) : []), [yacht, hours]);
  const chosen = useMemo(() => offered.filter((s) => picked[s.slug]), [offered, picked]);
  // today in Dubai, for the offers: one whose days have passed is not shown and not charged. Read in the browser, not
  // while the page is built: the pages are kept until something is published, and a date read then would be frozen
  // into them (Next refuses it outright).
  const today = useSyncExternalStore(noChanges, dubaiToday, () => "");
  /** the offer on the yacht in hand, while it runs */
  const deal = yacht ? offerNow(yacht, today) : null;
  const total = yacht && hours ? totalOf(yacht, hours, chosen, priceNow(yacht, today)) : 0;
  /** the one in hand, held to the list: what was kept from another page may not be offered here any more */
  const forToday = OCCASIONS.includes(occasion) ? occasion : NO_OCCASION;
  /** what the day is for: the one picked off the list, or what they wrote when none of them fits */
  const forWhat = forToday === OTHER_OCCASION ? note.trim() || OTHER_OCCASION : forToday;
  /** anything else they wanted us to know; when they wrote the occasion themselves it is the occasion, not an aside */
  const extraNote = forToday === OTHER_OCCASION ? "" : note.trim();
  /** the start being set in the time step, before it is settled */
  const startAt = time24(hour12, minute, half);

  /** what a yacht is, in the words the chat says it in; how she stands today comes first, since it decides the rest */
  const describe = (y: ChatYacht) => {
    const sale = offerNow(y, today);
    return [
      `${statusText(readAvailability(y.slug))} — ${lowerFirst(stateNote(readAvailability(y.slug)))}`,
      "",
      y.summary,
      "",
      // the offer first, as the yacht's page puts it, then the usual price it stands against
      sale
        ? `Offer: ${money(sale.value)} per ${y.priceUnit} instead of ${money(sale.was)} — ${sale.off}% off${sale.until ? `, until ${dayLabel(sale.until)}` : ""}`
        : y.price > 0
          ? `Price: ${money(y.price)} per ${y.priceUnit}`
          : "Price: ask us",
      y.fullDay > 0 ? `Full day: ${money(y.fullDay)}` : "",
      y.guests > 0 ? `Guests: up to ${y.guests}` : "",
      y.crew ? `On board: a captain and ${y.crew} crew` : "",
      y.points.length ? `\nWhat comes with it:\n${y.points.map((p) => `• ${p}`).join("\n")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  };

  const chooseYacht = (y: ChatYacht) => {
    setYacht(y);
    setPicked({});
    setHours(0);
    say(
      { from: "you", text: y.title },
      { from: "bot", text: describe(y) },
      { from: "bot", text: "Which of our services is this for? Pick the closest one, and add anything you would like us to know." },
    );
    setStep("occasion");
  };

  const askHours = () => {
    say({ from: "bot", text: "How long would you like to be out?" });
    setStep("hours");
  };

  /** The photos come into the talk itself, as cards to tap: nobody is sent off to another page mid-booking. */
  const seePhotos = () => {
    if (!yacht) return;
    say(
      { from: "you", text: "Yes, show me the photos" },
      yacht.photos.length
        ? { from: "bot", text: `Here she is. Tap a photo to see it large.`, photos: yacht.photos }
        : { from: "bot", text: "I have no photos of this one to hand — our captain will send them to you on WhatsApp." },
      { from: "bot", text: "How long would you like to be out?" },
    );
    setStep("hours");
  };

  const chooseHours = (h: number) => {
    setHours(h);
    const list = yacht ? servicesFor(yacht.packages, h) : [];
    say({ from: "you", text: hoursLabel(h) });
    if (list.length) {
      say({ from: "bot", text: "Would you like to add any of these? Tap the ones you want." });
      setStep("extras");
    } else {
      say({ from: "bot", text: "Which day would you like?" });
      setStep("date");
    }
  };

  const doneExtras = () => {
    const list = chosen.length ? chosen.map((s) => s.title).join(", ") : "Nothing extra";
    say({ from: "you", text: list }, { from: "bot", text: "Which day would you like?" });
    setStep("date");
  };

  const chooseDay = (iso: string) => {
    setDate(iso);
    say({ from: "you", text: dayLabel(iso) }, { from: "bot", text: "And what time would you like to set off?" });
    setStep("time");
  };

  const chooseTime = () => {
    const at = time24(hour12, minute, half);
    setTime(at);
    // the seats are said out loud: a short list is the boat being small, not the chat forgetting the rest
    const seats = yacht?.guests ?? 0;
    say({ from: "you", text: spanLabel(at, hours) }, { from: "bot", text: seats > 0 ? `How many of you will be coming? This boat takes ${seats}.` : "How many of you will be coming?" });
    setStep("guests");
  };

  const chooseGuests = (n: number) => {
    if (!yacht) return;
    setGuests(n);
    say(
      { from: "you", text: `${n} guests` },
      {
        from: "bot",
        text: `${yacht.title}, ${hoursLabel(hours)}\n${dayLabel(date)}, ${spanLabel(time, hours)}\n${n} guests${forWhat ? ` · ${forWhat}` : ""}${total > 0 ? `\nTotal: ${money(total)}` : ""}`,
      },
      {
        from: "bot",
        text: `${TERMS_LIST.join("\n")}\n\nYour name and number, and I will send it to the captain.`,
      },
    );
    setStep("who");
  };

  const chooseOccasion = () => {
    say({ from: "you", text: [forWhat, extraNote].filter(Boolean).join(" — ") || "Not sure yet" }, { from: "bot", text: "Would you like to see the photos first?" });
    setStep("photos");
  };

  /** Everything the trip is, in the words the crew reads on WhatsApp when the booking itself could not be kept */
  const askOnWhatsApp = () =>
    `${whatsapp}&text=${encodeURIComponent(
      [
        `Hello, I would like to book ${yacht?.title ?? "a yacht"}.`,
        `${dayLabel(date)} · ${spanLabel(time, hours)} (${hoursLabel(hours)})`,
        `${guests} guests${forWhat ? ` · ${forWhat}` : ""}`,
        extraNote,
        chosen.length ? `With: ${chosen.map((s) => s.title).join(", ")}` : "",
        total > 0 ? `Total on the website: ${money(total)}` : "",
        `${name.trim()} · +${dial} ${digits}`,
      ]
        .filter(Boolean)
        .join("\n"),
    )}`;

  /**
   * "Book it": the booking is kept for the crew and WhatsApp opens on the spot with the message in it, so the trip is
   * talked through there and nothing has to be typed again. The tab is opened while the tap is still the browser's own
   * doing — one opened after the answer comes back is blocked as a pop-up.
   *
   * If the booking cannot be kept — anything but a sign-in that is wanted first — the trip still goes to the crew on
   * WhatsApp, with every part of it written out, rather than being lost on an error.
   */
  const send = async () => {
    if (!yacht) return;
    setSending(true);
    setTrouble("");
    const tab = window.open("about:blank", "_blank");
    const goOn = (href: string) => {
      if (!tab) return false; // the browser held it back: the button on the last step opens it by hand
      tab.opener = null;
      tab.location.href = href;
      return true;
    };
    const mine = { from: "you", text: `${name.trim()} · +${dial} ${digits}` } as const;
    try {
      const answer = await fetch("/api/bookings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          service: yacht.slug,
          name: name.trim(),
          phone: `+${dial} ${digits}`,
          date,
          time,
          hours,
          guests,
          message: chatNote(yacht, hours, chosen, total, { time, occasion: forWhat, note: extraNote, offer: deal }),
        }),
      });
      const body = (await answer.json().catch(() => ({}))) as { ref?: string; whatsapp?: string; error?: string };
      if (!answer.ok || !body.ref) {
        if (answer.status === 401) {
          tab?.close();
          setTrouble("sign-in");
          return;
        }
        const href = askOnWhatsApp();
        const opened = goOn(href);
        setBooked({ ref: "", whatsapp: href });
        say(mine, {
          from: "bot",
          text: `${body.error || "I could not keep the booking just now"} — so the whole trip is written out in a WhatsApp message instead.\n${opened ? "Send it" : "Tap the button below to send it"} and our captain will take it from there.`,
        });
        setStep("done");
        return;
      }
      const href = body.whatsapp || askOnWhatsApp();
      const opened = goOn(href);
      setBooked({ ref: body.ref, whatsapp: href });
      // the yacht has just been taken: the count beside "My Orders" and every status on the page read it again
      window.dispatchEvent(new CustomEvent("seaseekers:orders-changed"));
      say(mine, {
        from: "bot",
        text: `Your booking is ${body.ref}, and these hours are now held for you — the yacht reads "waiting for confirmation" until our captain says yes.\n${opened ? "WhatsApp is open with it — send the message" : "Send it to us on WhatsApp"} and they will confirm the time and the final price.`,
      });
      setStep("done");
    } catch {
      const href = askOnWhatsApp();
      const opened = goOn(href);
      setBooked({ ref: "", whatsapp: href });
      say(mine, {
        from: "bot",
        text: `We could not reach us just now — so the whole trip is written out in a WhatsApp message instead.\n${opened ? "Send it" : "Tap the button below to send it"} and our captain will take it from there.`,
      });
      setStep("done");
    } finally {
      setSending(false);
    }
  };

  const country = DIALS.find((d) => d.code === dial) ?? DIALS[0];
  const digits = phone.replace(/\D/g, "");
  const phoneOk = country.digits.test(digits);
  const ready = name.trim().length > 1 && phoneOk;

  return (
    <>
      {/* the button joins the WhatsApp and Instagram ones at the edge of the screen */}
      <button
        type="button"
        onClick={() => {
          if (open) return hide();
          setOnPage(true); // a tap before the panel has been put on the page still opens it
          setOpen(true);
        }}
        aria-expanded={open}
        aria-controls="ss-chat"
        aria-label={open ? "Put the chat away" : "Chat with the Sea Seakers robot"}
        title={open ? "Put the chat away" : "Chat with the Sea Seakers robot"}
        className="pointer-events-auto grid size-11 place-items-center rounded-xl bg-gold text-ink shadow-[0_8px_24px_-10px_rgb(0_0_0/0.6)] ring-1 ring-white/20 transition-[scale,translate,background-color] duration-300 hover:-translate-x-1 hover:scale-105 hover:bg-gold-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold md:size-12"
      >
        {open ? (
          <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        ) : (
          <RobotIcon className="size-6 md:size-7" />
        )}
      </button>

      {onPage &&
        createPortal(
          <div
            id="ss-chat"
            role="dialog"
            aria-label="Sea Seakers Chat Bot"
            aria-hidden={!open}
            inert={!open}
            className={`pointer-events-auto fixed bottom-4 right-3 z-50 flex max-h-[min(34rem,calc(100svh-2rem))] w-[min(21rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-(--rule) bg-(--card) text-ink shadow-[0_30px_60px_-24px_rgb(6_34_43/0.65)] transition-[opacity,translate] duration-300 md:bottom-6 md:right-20 ${
              open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
            }`}
          >
            <div className="flex items-center justify-between gap-3 border-b border-(--rule) bg-navy-deep px-4 py-3 text-white">
              <p className="flex items-center gap-2 text-[0.9375rem] font-medium">
                <RobotIcon className="size-5 text-gold" />
                Sea Seakers Chat Bot
              </p>
              <span className="-mr-1.5 flex items-center">
                {/* out of the way, trip and all; the cross beside it lets the trip go */}
                <button
                  type="button"
                  onClick={hide}
                  aria-label="Put the chat away and keep my trip"
                  title="Put it away"
                  className="grid size-8 place-items-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                >
                  <svg viewBox="0 0 24 24" aria-hidden className="size-4.5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
                    <path d="M6 17h12" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close the chat and start again next time"
                  title="Close"
                  className="grid size-8 place-items-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                >
                  <svg viewBox="0 0 24 24" aria-hidden className="size-4.5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
              </span>
            </div>

            <div ref={talk} data-lenis-prevent className="scroll-thin flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-4">
              {said.map((s, i) => (
                <Bubble key={i} said={s} onOpen={(photos, at) => setShot({ photos, at })} />
              ))}
              {typing && <Dots />}
            </div>

            <div className={`border-t border-(--rule) bg-(--bg) p-3 transition-opacity duration-200 ${typing ? "pointer-events-none opacity-40" : ""}`}>
              {step === "ask" && (
                <div className="flex flex-wrap gap-2">
                  <Choice
                    onClick={() => {
                      sessionStorage.removeItem(PASSED);
                      say({ from: "you", text: "Yes" }, { from: "bot", text: "Lovely. Which of our yachts would you like?" });
                      setStep("yachts");
                    }}
                  >
                    Yes, please
                  </Choice>
                  <Choice
                    onClick={() => {
                      // the next page asks more briefly instead of saying all this again
                      sessionStorage.setItem(PASSED, "1");
                      say({ from: "you", text: "No" }, { from: "bot", text: "No trouble at all. Our captain is on WhatsApp whenever you need us." });
                      setStep("done");
                    }}
                  >
                    No, thank you
                  </Choice>
                </div>
              )}

              {step === "yachts" && (
                <div className="grid gap-2">
                  {data.yachts.map((y) => {
                    // the same offer the yacht's own page shows, so nobody has to go and look for it
                    const sale = offerNow(y, today);
                    return (
                      <button
                        key={y.slug}
                        type="button"
                        onClick={() => chooseYacht(y)}
                        className={`flex items-center justify-between gap-3 rounded-xl border bg-(--card) px-3.5 py-2.5 text-left transition-colors hover:border-(--accent) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent) ${
                          sale ? "border-(--accent)/45" : "border-(--rule)"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-[0.875rem] font-medium">{y.title}</span>
                            {sale && (
                              <span className="shrink-0 rounded-full bg-(--accent) px-1.5 py-px text-[0.625rem] font-semibold uppercase tracking-[0.06em] text-(--bg)">
                                {sale.off}% off
                              </span>
                            )}
                          </span>
                          {y.guests > 0 && <span className="block text-[0.75rem] text-(--mute)">Up to {y.guests} guests</span>}
                          {/* whether she can go out today, before the yacht is chosen */}
                          <BoatStatus slug={y.slug} className="mt-1.5" />
                        </span>
                        {y.price > 0 && (
                          <span className="shrink-0 text-right">
                            <span className="block text-[0.8125rem] font-medium text-(--accent)">{money(sale ? sale.value : y.price)}</span>
                            {sale && (
                              <s className="block text-[0.6875rem] text-(--mute)" aria-label={`instead of ${money(sale.was)}`}>
                                {money(sale.was)}
                              </s>
                            )}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {step === "photos" && (
                <div className="flex flex-wrap gap-2">
                  <Choice onClick={seePhotos} on>
                    Yes, show the photos
                  </Choice>
                  <Choice
                    onClick={() => {
                      say({ from: "you", text: "No, carry on" });
                      askHours();
                    }}
                  >
                    No, carry on
                  </Choice>
                </div>
              )}

              {step === "hours" && yacht && (
                <div className="flex flex-wrap gap-2">
                  {lengthsOf(yacht).map((h) => (
                    <Choice key={h} onClick={() => chooseHours(h)}>
                      {hoursLabel(h)}
                    </Choice>
                  ))}
                </div>
              )}

              {step === "extras" && (
                <div className="grid gap-2">
                  <div data-lenis-prevent className="scroll-thin max-h-36 space-y-1 overflow-y-auto overscroll-contain">
                    {offered.map((s) => {
                      const on = Boolean(picked[s.slug]);
                      return (
                        <label key={s.slug} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-(--accent)/8">
                          <input type="checkbox" checked={on} onChange={(e) => setPicked((p) => ({ ...p, [s.slug]: e.target.checked }))} className="sr-only" />
                          <span
                            aria-hidden
                            className={`grid size-4.5 shrink-0 place-items-center rounded-md border ${on ? "border-(--accent) bg-(--accent) text-(--bg)" : "border-(--rule) bg-(--card)"}`}
                          >
                            {on && <Check className="size-3" />}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-medium">{s.title}</span>
                          <span className={`shrink-0 text-[0.75rem] ${s.price ? "font-medium" : "text-(--mute)"}`}>{s.price ? `+ ${money(s.price)}` : "Included"}</span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    {total > 0 && (
                      <p className="text-[0.8125rem] text-(--mute)">
                        Total so far: <span className="font-medium text-ink">{money(total)}</span>
                        {/* the offer is already in that number: say so, or it reads as the usual price */}
                        {deal && <span className="block text-[0.75rem] text-(--accent)">{deal.off}% offer counted in</span>}
                      </p>
                    )}
                    <Choice onClick={doneExtras} on>
                      {chosen.length ? "That is all" : "Nothing extra"}
                    </Choice>
                  </div>
                </div>
              )}

              {step === "date" && (
                /**
                 * The day is picked off a calendar, within the window the booking itself allows. The native field is
                 * laid over the whole row and made invisible: phones draw it in their own way — some with no calendar
                 * on it at all — so the icon and the day are ours and always there, while the tap still reaches the
                 * field underneath and opens the phone's own picker, wherever on the row it lands.
                 */
                <label className="relative flex w-full cursor-pointer items-center gap-2 rounded-xl border border-(--rule) bg-(--card) px-3 py-2.5 text-[0.875rem] transition-colors focus-within:border-(--accent) focus-within:shadow-[0_0_0_3px_#1257a833] hover:border-(--accent)">
                  <CalendarIcon className="size-4.5 shrink-0 text-(--accent)" />
                  <span className={`min-w-0 flex-1 truncate font-medium ${date ? "" : "text-(--mute)"}`}>{date ? dayLabel(date) : "Choose the day"}</span>
                  <span aria-hidden className="shrink-0 text-[0.75rem] font-medium text-(--accent)">
                    {date ? "Change" : "Pick"}
                  </span>
                  <input
                    type="date"
                    value={date}
                    min={days.min || undefined}
                    max={days.max || undefined}
                    onChange={(e) => e.target.value && chooseDay(e.target.value)}
                    onClick={(e) => {
                      // Chrome and Android open the calendar from anywhere on the row; Safari opens on the tap itself
                      try {
                        e.currentTarget.showPicker?.();
                      } catch {
                        /* not allowed here: the tap on the field opens it by itself */
                      }
                    }}
                    aria-label="The day of your trip"
                    className="absolute inset-0 size-full cursor-pointer appearance-none bg-transparent p-0 text-transparent opacity-0 outline-none [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                  />
                </label>
              )}

              {step === "time" && yacht && (
                <div className="grid gap-2">
                  <p className="text-[0.75rem] font-medium text-(--mute)">From</p>
                  <div className="flex items-center gap-1.5">
                    <select value={hour12} onChange={(e) => setHour12(Number(e.target.value))} aria-label="Hour" className={`${FIELD} min-w-0 flex-1 px-2`}>
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                    <span aria-hidden className="text-(--mute)">
                      :
                    </span>
                    <select value={minute} onChange={(e) => setMinute(Number(e.target.value))} aria-label="Minutes" className={`${FIELD} min-w-0 flex-1 px-2`}>
                      {[0, 15, 30, 45].map((m) => (
                        <option key={m} value={m}>
                          {String(m).padStart(2, "0")}
                        </option>
                      ))}
                    </select>
                    <div className="flex shrink-0 overflow-hidden rounded-xl border border-(--rule)">
                      {(["AM", "PM"] as const).map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setHalf(h)}
                          aria-pressed={half === h}
                          className={`px-2.5 py-2 text-[0.8125rem] font-medium transition-colors ${half === h ? "bg-(--accent) text-(--bg)" : "bg-(--card) hover:bg-(--accent)/10"}`}
                        >
                          {h}
                        </button>
                      ))}
                    </div>
                  </div>
                  {/* Until when: every end time the yacht's own lengths allow, so choosing one sets the length too */}
                  <label className="grid gap-1">
                    <span className="text-[0.75rem] font-medium text-(--mute)">Until</span>
                    <select value={hours} onChange={(e) => setHours(Number(e.target.value))} aria-label="When the trip ends" className={`${FIELD} w-full`}>
                      {lengthsOf(yacht).map((h) => (
                        <option key={h} value={h}>
                          {h >= 24 ? `The whole day (${hoursLabel(h)})` : `${timeLabel(endTime(startAt, h))} (${hoursLabel(h)})`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Choice onClick={chooseTime} on>
                    Set {spanLabel(startAt, hours)}
                  </Choice>
                </div>
              )}

              {step === "guests" && yacht && (
                <div data-lenis-prevent className="scroll-thin flex max-h-28 flex-wrap gap-2 overflow-y-auto overscroll-contain">
                  {guestCounts(yacht.guests).map((n) => (
                    <Choice key={n} onClick={() => chooseGuests(n)}>
                      {n}
                    </Choice>
                  ))}
                </div>
              )}

              {step === "occasion" && (
                /* what the day is for: one of the things the crew sets a boat up for, or their own words */
                <div className="grid gap-2">
                  <Picker value={forToday} onPick={setOccasion} options={OCCASIONS} placeholder="What is the day for?" label="What the trip is for" />
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={300}
                    placeholder={forToday === OTHER_OCCASION ? "Tell us what the day is for" : "Anything we should know? (optional)"}
                    aria-label={forToday === OTHER_OCCASION ? "What the day is for" : "Anything we should know"}
                    className={`${FIELD} w-full`}
                  />
                  <Choice onClick={chooseOccasion} on>
                    Carry on
                  </Choice>
                </div>
              )}

              {step === "who" && (
                <div className="grid gap-2">
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" className={`${FIELD} w-full`} />
                  <div className="flex items-stretch gap-2">
                    <select value={dial} onChange={(e) => setDial(e.target.value)} aria-label="Country code" className={`${FIELD} shrink-0`}>
                      {DIALS.map((d) => (
                        <option key={d.code} value={d.code}>
                          +{d.code} {d.name}
                        </option>
                      ))}
                    </select>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Your phone number"
                      inputMode="tel"
                      autoComplete="tel"
                      aria-invalid={digits.length > 0 && !phoneOk}
                      className={`${FIELD} w-full min-w-0 flex-1`}
                    />
                  </div>
                  {digits.length > 0 && !phoneOk && <p className="text-[0.75rem] leading-relaxed text-rose-700">{country.hint}</p>}
                  <div className="flex items-stretch gap-2">
                  {trouble === "sign-in" ? (
                    <a
                      href={`/api/auth/google?next=${encodeURIComponent(`/yachts/${yacht?.slug ?? ""}?chat=1`)}`}
                      onClick={() => sessionStorage.setItem(KEEP, "1")}
                      className="flex-1 rounded-xl bg-gold px-3 py-2 text-center text-[0.875rem] font-medium text-ink transition-colors hover:bg-gold-light"
                    >
                      Sign in with Google to book
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled={!ready || sending}
                      onClick={send}
                      className="flex-1 rounded-xl bg-gold px-3 py-2 text-[0.875rem] font-medium text-ink transition-[background-color,opacity] hover:bg-gold-light disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                    >
                      {sending ? "Sending…" : "Book it"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={startOver}
                    className="shrink-0 rounded-xl border border-(--rule) bg-(--card) px-3 py-2 text-[0.875rem] font-medium text-(--mute) transition-colors hover:border-(--accent) hover:text-(--fg) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)"
                  >
                    Cancel
                  </button>
                  </div>
                  {trouble && trouble !== "sign-in" && <p className="text-[0.75rem] leading-relaxed text-rose-700">{trouble}</p>}
                </div>
              )}

              {step === "done" && (
                <div className="flex flex-wrap gap-2">
                  <a
                    href={booked?.whatsapp || whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl bg-gold px-3 py-2 text-[0.8125rem] font-medium text-ink transition-colors hover:bg-gold-light"
                  >
                    {booked ? "Send it on WhatsApp" : "Talk on WhatsApp"}
                  </a>
                  {booked?.ref && (
                    <a
                      href="/orders"
                      className="rounded-xl border border-(--rule) bg-(--card) px-3 py-2 text-[0.8125rem] font-medium transition-colors hover:border-(--accent)"
                    >
                      See my orders
                    </a>
                  )}
                </div>
              )}

              {/* under the choices, where someone is already looking, so a wrong answer is easy to take back */}
              {past.length > 0 && (
                <button
                  type="button"
                  onClick={goBack}
                  className="mt-2.5 flex items-center gap-1 text-[0.8125rem] text-(--mute) transition-colors hover:text-(--accent) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)"
                >
                  <svg viewBox="0 0 24 24" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M15 18l-6-6 6-6" />
                  </svg>
                  Back a step
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}

      {/* A photo from the talk, large: the same on a phone, a tablet and a desktop, and over the chat rather than away from it */}
      {shot &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={shot.photos[shot.at]?.alt || "Photo"}
            onClick={() => setShot(null)}
            className="pointer-events-auto fixed inset-0 z-[70] flex flex-col items-center justify-center gap-3 bg-navy-deep/90 p-4 backdrop-blur-sm"
          >
            <button
              type="button"
              onClick={() => setShot(null)}
              aria-label="Close the photo"
              className="absolute right-3 top-3 grid size-10 place-items-center rounded-xl text-white/85 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative aspect-[4/3] w-full max-w-[min(46rem,94vw)] overflow-hidden rounded-2xl bg-navy-deep shadow-[0_30px_80px_-30px_rgb(0_0_0/0.8)]"
            >
              <CloudinaryImage
                key={shot.photos[shot.at]?.src}
                src={shot.photos[shot.at]?.src ?? ""}
                alt={shot.photos[shot.at]?.alt ?? ""}
                fill
                sizes="(min-width: 768px) 46rem, 94vw"
                className="object-contain"
              />
              {shot.photos.length > 1 &&
                ([
                  ["Previous photo", -1, "left-2", "M15 18l-6-6 6-6"],
                  ["Next photo", 1, "right-2", "M9 6l6 6-6 6"],
                ] as const).map(([label, by, side, path]) => (
                  <button
                    key={label}
                    type="button"
                    aria-label={label}
                    onClick={() => setShot((s) => s && { ...s, at: (s.at + by + s.photos.length) % s.photos.length })}
                    className={`absolute top-1/2 ${side} grid size-10 -translate-y-1/2 place-items-center rounded-xl bg-navy-deep/60 text-white transition-colors hover:bg-navy-deep/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold`}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                      <path d={path} />
                    </svg>
                  </button>
                ))}
            </div>
            <p className="text-[0.8125rem] tabular-nums text-white/85">
              {shot.at + 1} / {shot.photos.length}
            </p>
          </div>,
          document.body,
        )}
    </>
  );
}
