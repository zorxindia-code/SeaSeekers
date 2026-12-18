"use client";

import { useEffect, useId, useRef, useState } from "react";
import { COUNTRY_CODES } from "@/lib/booking";

// The country code of a phone number, with a search: type a country ("ind") or a code ("91") to find it.
// A button that opens a list under it; the arrows, Enter and Esc work as in any list. Sent in a hidden field.

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

export default function CountryCode({ name, defaultValue = "+971", className = "" }: { name: string; defaultValue?: string; className?: string }) {
  const [code, setCode] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  const needle = plain(find.trim()).replace(/^\+/, "");
  const shown = needle ? COUNTRY_CODES.filter(([c, country]) => plain(country).includes(needle) || c.slice(1).startsWith(needle)) : COUNTRY_CODES;
  const country = COUNTRY_CODES.find(([c]) => c === code)?.[1] ?? "";

  // a click anywhere else closes it
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  // the active one stays in sight while the arrows move it
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const show = () => {
    setFind("");
    setActive(Math.max(0, COUNTRY_CODES.findIndex(([c]) => c === code)));
    setOpen(true);
  };
  const pick = (c: string) => {
    setCode(c);
    setOpen(false);
    button.current?.focus();
  };

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (shown.length ? (i + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault(); // not the form: the code
      if (shown[active]) pick(shown[active][0]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation(); // the list closes, not the booking window
      setOpen(false);
      button.current?.focus();
    }
  };

  return (
    <div ref={box} className={`relative shrink-0 ${className}`}>
      <input type="hidden" name={name} value={code} />
      <button
        ref={button}
        type="button"
        aria-label={`Country code: ${code} ${country}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            show();
          }
        }}
        className="flex h-full w-full items-center justify-between gap-1.5 rounded-xl border border-(--rule) bg-(--card) px-3 py-3 text-base text-(--fg) outline-none transition-[border-color,box-shadow] focus:border-(--accent) focus:shadow-[0_0_0_3px_#1257a833]"
      >
        <span className="truncate">
          {code} <span className="text-(--mute)">{country}</span>
        </span>
        <svg viewBox="0 0 24 24" aria-hidden className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth={2}>
          <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div className="absolute left-0 top-[calc(100%+0.4rem)] z-20 w-[17rem] overflow-hidden rounded-xl border border-(--rule) bg-(--card) shadow-[0_18px_40px_-18px_rgb(0_0_0/0.45)]">
          <div className="border-b border-(--rule) p-2">
            <input
              autoFocus
              type="search"
              value={find}
              onChange={(e) => {
                setFind(e.target.value);
                setActive(0);
              }}
              onKeyDown={keys}
              placeholder="Search country or code"
              aria-label="Search country or code"
              aria-controls={`${id}-list`}
              aria-activedescendant={shown[active] ? `${id}-${active}` : undefined}
              role="combobox"
              aria-expanded
              className="w-full rounded-xl border border-(--rule) px-3 py-2 text-[0.9375rem] outline-none focus:border-(--accent)"
            />
          </div>
          <ul ref={list} id={`${id}-list`} role="listbox" aria-label="Country codes" className="max-h-60 overflow-y-auto overscroll-contain py-1">
            {shown.map(([c, name], i) => (
              <li
                key={`${c}${name}`}
                id={`${id}-${i}`}
                role="option"
                aria-selected={c === code}
                onPointerEnter={() => setActive(i)}
                onClick={() => pick(c)}
                className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-[0.9375rem] ${i === active ? "bg-gold/25" : ""}`}
              >
                <span className="w-12 shrink-0 tabular-nums font-medium">{c}</span>
                <span className="min-w-0 flex-1 truncate">{name}</span>
                {c === code && (
                  <svg viewBox="0 0 24 24" aria-hidden className="size-4 shrink-0 text-(--accent)" fill="none" stroke="currentColor" strokeWidth={3}>
                    <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </li>
            ))}
            {!shown.length && <li className="px-3 py-3 text-[0.875rem] text-(--mute)">No country matches “{find}”.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
