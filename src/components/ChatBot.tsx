"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check } from "@/components/Icons";
import { dayLabel, dubaiDay, hoursLabel, time24, timeLabel } from "@/lib/booking";
import { servicesFor } from "@/lib/categories";
import { chatNote, lengthsOf, totalOf, type ChatData, type ChatYacht } from "@/lib/chat";

// The chat at the right edge of the website: it welcomes a visitor, shows the yachts and what each one costs, works
// out the trip with them and books it. There is no outside service behind it — every answer comes from the yachts and
// the prices the admin keeps (src/lib/chat.ts), handed over with the page, so a step costs nothing and never waits.
// The booking it makes is the website's own (POST /api/bookings): the crew sees it in the admin panel, and the visitor
// is handed the same WhatsApp message the booking form hands over.
//
// It holds what has been said so far, so sending someone to a yacht's photos does not lose the trip they were
// planning: the chat is still there on the page they land on, open at the step they left.

const money = (n: number) => `AED ${n.toLocaleString("en-US")}`;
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

type Step = "ask" | "yachts" | "photos" | "hours" | "extras" | "date" | "time" | "guests" | "who" | "done";
type Said = { from: "bot" | "you"; text: string };
/** What the chat held before a move forward, so one step can be taken back and the choice made again */
type Snap = { step: Step; said: Said[]; yacht: ChatYacht | null; hours: number; picked: Record<string, boolean>; date: string; time: string; guests: number };
type Kept = { step: Step; said: Said[]; slug: string; hours: number; picked: Record<string, boolean>; date: string; time: string; guests: number; open: boolean };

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

/** How many guests to offer, never more than the yacht takes */
const guestCounts = (most: number) => {
  const top = most > 0 ? most : 20;
  const some = [1, 2, 4, 6, 8, 10, 12, 15, 18, 20, 25, 30].filter((n) => n <= top);
  return some.includes(top) ? some : [...some, top];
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

const Bubble = ({ said }: { said: Said }) =>
  said.from === "bot" ? (
    <p className="max-w-[88%] whitespace-pre-line rounded-2xl rounded-tl-sm bg-(--bg) px-3.5 py-2.5 text-[0.875rem] leading-relaxed">{said.text}</p>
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

const FIELD =
  "rounded-xl border border-(--rule) bg-(--card) px-3 py-2 text-[0.875rem] text-(--fg) outline-none transition-[border-color,box-shadow] focus:border-(--accent) focus:shadow-[0_0_0_3px_#1257a833]";

export default function ChatBot({ data, whatsapp }: { data: ChatData; whatsapp: string }) {
  const router = useRouter();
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
    setName("");
    setPhone("");
    setBooked(null);
    setTrouble("");
  }, [hide]);

  /**
   * On every page: pick the trip up where it was left, or else say hello — briefly, if the offer of help was turned
   * down earlier. It opens itself on the first page of a visit; once closed by hand it stays closed.
   */
  beforePaint(() => {
    let show: ReturnType<typeof setTimeout> | undefined;
    setDays(dayWindow());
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
      setOnPage(true);
      if (kept.open && !shut) setOpen(true);
    } else {
      if (sessionStorage.getItem(PASSED)) setSaid(HELLO_AGAIN);
      setOnPage(true);
      if (!shut) show = setTimeout(() => setOpen(true), 1200);
    }
    return () => {
      if (show) clearTimeout(show);
    };
  }, [data.yachts]);

  /** keep the trip being planned, so the next page carries on from here */
  useEffect(() => {
    if (!onPage) return;
    if (step === "ask" || step === "done") return sessionStorage.removeItem(TALK);
    const kept: Kept = { step, said, slug: yacht?.slug ?? "", hours, picked, date, time, guests, open };
    sessionStorage.setItem(TALK, JSON.stringify(kept));
  }, [onPage, step, said, yacht, hours, picked, date, time, guests, open]);

  // every move forward is remembered, as it was just before it was made
  useEffect(() => {
    const now: Snap = { step, said, yacht, hours, picked, date, time, guests };
    const before = was.current;
    was.current = now;
    if (!before) return;
    if (backing.current) return void (backing.current = false);
    if (before.step !== step) setPast((s) => [...s, before]);
  }, [step, said, yacht, hours, picked, date, time, guests]);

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
  };

  // the newest line is the one to read
  useEffect(() => {
    talk.current?.scrollTo({ top: talk.current.scrollHeight, behavior: "smooth" });
  }, [said, step, typing]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && hide();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open, hide]);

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
  const total = yacht && hours ? totalOf(yacht, hours, chosen) : 0;

  /** what a yacht is, in the words the chat says it in */
  const describe = (y: ChatYacht) =>
    [
      y.summary,
      "",
      y.price > 0 ? `Price: ${money(y.price)} per ${y.priceUnit}` : "Price: ask us",
      y.fullDay > 0 ? `Full day: ${money(y.fullDay)}` : "",
      y.guests > 0 ? `Guests: up to ${y.guests}` : "",
      y.crew ? `On board: a captain and ${y.crew} crew` : "",
      y.points.length ? `\nWhat comes with it:\n${y.points.map((p) => `• ${p}`).join("\n")}` : "",
    ]
      .filter(Boolean)
      .join("\n");

  const chooseYacht = (y: ChatYacht) => {
    setYacht(y);
    setPicked({});
    setHours(0);
    say({ from: "you", text: y.title }, { from: "bot", text: describe(y) }, { from: "bot", text: "Would you like to see the photos first?" });
    setStep("photos");
  };

  const askHours = () => {
    say({ from: "bot", text: "How long would you like to be out?" });
    setStep("hours");
  };

  /** Its own page, with every photo on it. The chat stays where it is, open at this step. */
  const seePhotos = () => {
    if (!yacht) return;
    say({ from: "you", text: "Yes, show me the photos" }, { from: "bot", text: "The photos are on the page behind me — have a look, I will wait." });
    setStep("hours");
    say({ from: "bot", text: "How long would you like to be out?" });
    waits.current.push(setTimeout(() => router.push(`/yachts/${yacht.slug}`), BEAT + 150));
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
    say({ from: "you", text: timeLabel(at) }, { from: "bot", text: "How many of you will be coming?" });
    setStep("guests");
  };

  const chooseGuests = (n: number) => {
    if (!yacht) return;
    setGuests(n);
    say(
      { from: "you", text: `${n} guests` },
      {
        from: "bot",
        text: `${yacht.title}, ${hoursLabel(hours)}, ${dayLabel(date)} at ${timeLabel(time)}, ${n} guests${total > 0 ? `.\nTotal: ${money(total)}` : "."}\n\nYour name and number, and I will send it to the crew.`,
      },
    );
    setStep("who");
  };

  const send = async () => {
    if (!yacht) return;
    setSending(true);
    setTrouble("");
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
          message: chatNote(yacht, hours, chosen, total),
        }),
      });
      const body = (await answer.json().catch(() => ({}))) as { ref?: string; whatsapp?: string; error?: string };
      if (!answer.ok || !body.ref) {
        setTrouble(answer.status === 401 ? "sign-in" : body.error || "That did not go through. Please try again, or write to us on WhatsApp.");
        return;
      }
      setBooked({ ref: body.ref, whatsapp: body.whatsapp ?? whatsapp });
      say(
        { from: "you", text: `${name.trim()} · +${dial} ${digits}` },
        { from: "bot", text: `All done. Your booking is ${body.ref}.\nOur crew will call you to confirm the time and the final price.` },
      );
      setStep("done");
    } catch {
      setTrouble("We could not reach us just now. Please try again, or write to us on WhatsApp.");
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
                <Bubble key={i} said={s} />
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
                      say({ from: "you", text: "No" }, { from: "bot", text: "No trouble at all. Our crew is on WhatsApp whenever you need us." });
                      setStep("done");
                    }}
                  >
                    No, thank you
                  </Choice>
                </div>
              )}

              {step === "yachts" && (
                <div className="grid gap-2">
                  {data.yachts.map((y) => (
                    <button
                      key={y.slug}
                      type="button"
                      onClick={() => chooseYacht(y)}
                      className="flex items-center justify-between gap-3 rounded-xl border border-(--rule) bg-(--card) px-3.5 py-2.5 text-left transition-colors hover:border-(--accent) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--accent)"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[0.875rem] font-medium">{y.title}</span>
                        {y.guests > 0 && <span className="block text-[0.75rem] text-(--mute)">Up to {y.guests} guests</span>}
                      </span>
                      {y.price > 0 && <span className="shrink-0 text-[0.8125rem] font-medium text-(--accent)">{money(y.price)}</span>}
                    </button>
                  ))}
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
                      </p>
                    )}
                    <Choice onClick={doneExtras} on>
                      {chosen.length ? "That is all" : "Nothing extra"}
                    </Choice>
                  </div>
                </div>
              )}

              {step === "date" && (
                <div className="flex items-center gap-2">
                  {/* the day is picked off a calendar, the same window the booking form allows */}
                  <input
                    type="date"
                    value={date}
                    min={days.min || undefined}
                    max={days.max || undefined}
                    onChange={(e) => e.target.value && chooseDay(e.target.value)}
                    aria-label="The day of your trip"
                    className={`${FIELD} min-w-0 flex-1`}
                  />
                </div>
              )}

              {step === "time" && (
                <div className="grid gap-2">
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
                  <Choice onClick={chooseTime} on>
                    Set {timeLabel(time24(hour12, minute, half))}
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
                      href={`/api/auth/google?next=/yachts/${yacht?.slug ?? ""}`}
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
                  {booked && (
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
    </>
  );
}
