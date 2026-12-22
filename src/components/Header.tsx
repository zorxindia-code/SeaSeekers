"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MenuIcon } from "@/components/Icons";
import { company } from "@/lib/content";
import { BTN } from "@/lib/motion";
import { movedLink, ORDERS } from "@/lib/links";

type Account = {
  /** whether signing in is offered at all (the keys of Google are set) */
  login: boolean;
  customer: { name: string; email: string } | null;
  /** how many bookings they have, for the count beside "My Orders" */
  orders: number;
};

/**
 * Who is signed in, and how many bookings they have. It is asked for once a page, and again whenever a booking is
 * made, changed or taken away (OrderCard, BookNow) or someone signs out.
 */
function useAccount(): [Account, () => void] {
  const [account, setAccount] = useState<Account>({ login: false, customer: null, orders: 0 });
  const ask = useRef(() => {});
  useEffect(() => {
    let here = true;
    ask.current = () =>
      fetch("/api/auth/me")
        .then((r) => (r.ok ? r.json() : null))
        .then((me) => {
          if (here)
            setAccount({ login: Boolean(me?.login), customer: me?.customer ?? null, orders: Number(me?.orders) || 0 });
        })
        .catch(() => {});
    ask.current();
    const again = () => ask.current();
    window.addEventListener("seaseekers:orders-changed", again);
    return () => {
      here = false;
      window.removeEventListener("seaseekers:orders-changed", again);
    };
  }, []);
  return [account, () => ask.current()];
}

/** The count itself: a small round number, said in full to a screen reader */
function Count({ n, className = "" }: { n: number; className?: string }) {
  if (n <= 0) return null;
  return (
    <span
      aria-label={`${n} booking${n === 1 ? "" : "s"}`}
      className={`inline-grid min-w-5 shrink-0 place-items-center rounded-full bg-gold px-1.5 py-0.5 text-[0.6875rem] font-semibold leading-none text-navy-deep ${className}`}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** Out: the cookie goes, their name and count go with it, and they land on the home page */
const signOut = async (after: () => void, router: { push: (to: string) => void; refresh: () => void }) => {
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
  after(); // the name goes, and so does the count beside "My Orders"
  // away from anything of theirs that is on the screen, and the pages are drawn again without them
  router.push("/");
  router.refresh();
};

/**
 * Who is signed in, at the end of the bar: their name, and under it the way to their bookings and out again. Nothing
 * is shown where signing in is not offered at all; signed out, it is the way in.
 */
function Account({ account, onChange }: { account: Account; onChange: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // the panel closes on a click outside it or on Escape
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  if (!account.login) return null;
  const who = account.customer;
  if (!who)
    return (
      <a
        href={`/api/auth/google?next=${ORDERS}`}
        className="shrink-0 rounded-xl border border-white/30 px-3 py-1.5 text-[0.9rem] transition-colors duration-300 hover:border-gold hover:text-gold-light"
      >
        Sign in
      </a>
    );

  const name = who.name.trim() || who.email;
  const first = name.split(" ")[0];
  const initial = (name[0] || "?").toUpperCase();

  const leave = async () => {
    setBusy(true);
    await signOut(onChange, router);
    setBusy(false);
    setOpen(false);
  };

  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-xl border border-white/25 py-1.5 pl-1.5 pr-2.5 transition-colors duration-300 hover:border-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
      >
        <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-gold text-[0.8rem] font-semibold text-navy-deep">
          {initial}
        </span>
        <span className="hidden max-w-28 truncate text-[0.9rem] sm:block">{first}</span>
        <svg aria-hidden viewBox="0 0 24 24" className={`size-4 shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
        <span className="sr-only">{`Signed in as ${name}`}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border border-(--rule) bg-(--card) p-2 text-(--fg) shadow-[0_20px_45px_-20px_rgb(6_34_43/0.55)]">
          <p className="px-3 pb-2 pt-2.5">
            <span className="block truncate font-medium leading-snug">{name}</span>
            <span className="mt-0.5 block truncate text-[0.8125rem] leading-snug text-(--mute)">{who.email}</span>
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={leave}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[0.9375rem] text-rose-700 transition-colors hover:bg-rose-600/8 disabled:opacity-60"
          >
            <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
            </svg>
            {busy ? "Signing out…" : "Sign out"}
          </button>
        </div>
      )}
    </div>
  );
}

/** Tells MotionRoot to pause / resume smooth scrolling while the menu covers the page. */
const setScrollLocked = (locked: boolean) => {
  document.documentElement.style.overflow = locked ? "hidden" : "";
  window.dispatchEvent(new CustomEvent("seaseekers:scroll-lock", { detail: locked }));
};

export default function Header({
  links: items,
  cta,
  email,
  mobile,
  logoAlt,
  home = true,
}: {
  links: { href: string; label: string }[];
  cta: string;
  email: string;
  mobile: string;
  logoAlt: string;
  /** on the home page, where #links stay on the page */
  home?: boolean;
}) {
  const at = (link: string) => {
    const href = movedLink(link);
    return !home && href.startsWith("#") ? `/${href}` : href;
  };
  const router = useRouter();
  const [account, askAgain] = useAccount();
  // their own bookings last: a page of the website, kept out of the links the admin writes because it is not one
  const orders = account.orders;
  const links = [...items.map((l) => ({ ...l, href: at(l.href), count: 0 })), { label: "My Orders", href: ORDERS, count: orders }];
  const [open, setOpen] = useState(false);
  // Clear over the hero and the full-screen pictures; frosted glass in the page's own tone elsewhere
  const [glass, setGlass] = useState(false);

  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      const after = document.querySelector("[data-after-hero]");
      const past = after ? after.getBoundingClientRect().top <= 104 : window.scrollY > 40;
      const over = [...document.querySelectorAll("[data-over]")].some((el) => {
        const r = el.getBoundingClientRect();
        return r.top <= 40 && r.bottom > 40;
      });
      setGlass(past && !over);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    // The hero's pin spacer is added after first paint and changes where the next section sits
    const ro = new ResizeObserver(check);
    ro.observe(document.body);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const solid = glass && !open; // over the open (navy) menu the bar stays light-on-dark

  useEffect(() => {
    setScrollLocked(open);
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    // Rotating a tablet to landscape (desktop nav) closes the menu
    const mq = window.matchMedia("(min-width: 1024px)");
    const onMq = () => mq.matches && setOpen(false);
    window.addEventListener("keydown", onKey);
    mq.addEventListener("change", onMq);
    return () => {
      window.removeEventListener("keydown", onKey);
      mq.removeEventListener("change", onMq);
    };
  }, [open]);

  useEffect(() => () => setScrollLocked(false), []);

  const close = () => setOpen(false);

  return (
    <header className="curtain-in curtain-from-top fixed inset-x-0 top-0 z-50">
      {/* Full-screen menu (phones & tablets) */}
      <div
        id="site-menu"
        aria-hidden={!open}
        inert={!open}
        className={`fixed inset-0 bg-navy-deep text-white transition-[clip-path] duration-[900ms] ease-[cubic-bezier(0.77,0,0.18,1)] lg:hidden ${
          open ? "[clip-path:inset(0_0_0_0)]" : "pointer-events-none [clip-path:inset(0_0_100%_0)]"
        }`}
      >
        <div className="container-x flex h-full flex-col justify-between pb-10 pt-28 sm:pt-32">
          <nav aria-label="Menu">
            <ul className="space-y-2 sm:space-y-4">
              {links.map((l, i) => (
                <li key={i} className="overflow-hidden">
                  <a
                    href={l.href}
                    onClick={close}
                    style={{ transitionDelay: open ? `${300 + i * 80}ms` : "0ms" }}
                    className={`group flex items-center gap-4 py-1 transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.19,1,0.22,1)] ${
                      open ? "translate-y-0 opacity-100" : "translate-y-full opacity-0"
                    }`}
                  >
                    <MenuIcon link={l} className="size-5 shrink-0 text-gold sm:size-6" />
                    <span className="display text-[clamp(1.5rem,min(7vw,5svh),2.75rem)] leading-[1.15] transition-colors group-hover:text-gold">
                      {l.label}
                    </span>
                    <Count n={l.count} className="mt-1" />
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div
            style={{ transitionDelay: open ? "650ms" : "0ms" }}
            className={`flex flex-col items-start gap-6 border-t border-white/15 pt-8 transition-opacity duration-700 ${
              open ? "opacity-100" : "opacity-0"
            }`}
          >
            {account.customer && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/70">
                <span className="truncate">Signed in as {account.customer.name.trim() || account.customer.email}</span>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    void signOut(askAgain, router);
                  }}
                  className="underline decoration-gold/60 underline-offset-4 transition-colors hover:text-gold-light"
                >
                  Sign out
                </button>
              </p>
            )}
            <address className="space-y-1 text-sm not-italic text-white/60">
              <p>{email}</p>
              <p>{mobile} · Dubai UAE</p>
            </address>
            <a
              href={at("#contact")}
              onClick={close}
              className={`bg-gold px-10 py-4 font-medium text-navy-deep hover:bg-gold-light ${BTN}`}
            >
              {cta}
            </a>
          </div>
        </div>
      </div>

      {/* Top bar */}
      <div
        style={{ viewTransitionName: "site-header" }}
        className={`relative border-b transition-[translate,border-color,background-color] duration-500 ease-out ${
          solid
            ? "border-white/10 bg-navy-deep text-white"
            : "border-transparent text-white"
        }`}
      >
        <div
          className={`container-x flex items-center justify-between transition-[padding] duration-500 ${
            solid ? "py-2" : "py-3 md:py-4"
          }`}
        >
          <a href={home ? "#top" : "/"} onClick={close} className="shrink-0 cursor-pointer transition-opacity duration-300 hover:opacity-80">
            <Image
              src={company.logo.src}
              width={81}
              height={72}
              alt={logoAlt}
              preload
              className={`w-auto transition-[height,filter] duration-500 ${solid ? "h-11 md:h-12" : "h-14 brightness-150 md:h-[4.5rem]"}`}
            />
          </a>
          <nav aria-label="Main" className="flex items-center gap-6 sm:gap-8">
            <ul className="hidden items-center gap-8 lg:flex">
              {links.map((l) => (
                <li key={l.label}>
                  <a href={l.href} className="relative inline-flex cursor-pointer items-center gap-2 py-2 text-[0.95rem] transition-colors duration-300 hover:text-gold-light after:absolute after:inset-x-0 after:bottom-0 after:h-px after:origin-left after:scale-x-0 after:bg-gold after:transition-[scale] after:duration-500 hover:after:scale-x-100">
                    {l.label}
                    <Count n={l.count} />
                  </a>
                </li>
              ))}
            </ul>
            <Account account={account} onChange={askAgain} />
            {/* Three-line menu button → turns into an X */}
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              aria-controls="site-menu"
              aria-label={open ? "Close menu" : "Open menu"}
              className="relative -mr-2 grid h-10 w-10 place-items-center lg:hidden"
            >
              <span className="relative block h-3.5 w-7">
                <span
                  className={`absolute left-0 top-0 h-px w-full bg-current transition-transform duration-500 ease-[cubic-bezier(0.77,0,0.18,1)] ${
                    open ? "translate-y-[7px] rotate-45" : ""
                  }`}
                />
                <span
                  className={`absolute left-0 top-[7px] h-px w-full bg-current transition-[opacity,transform] duration-300 ${
                    open ? "scale-x-0 opacity-0" : ""
                  }`}
                />
                <span
                  className={`absolute left-0 top-[14px] h-px bg-current transition-[transform,width] duration-500 ease-[cubic-bezier(0.77,0,0.18,1)] ${
                    open ? "w-full -translate-y-[7px] -rotate-45" : "w-4"
                  }`}
                />
              </span>
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
}
