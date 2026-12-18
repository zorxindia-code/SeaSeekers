"use client";

import { useEffect, useRef } from "react";

/**
 * A round label that follows the mouse over pictures that open a page (data-cursor="View"). For a mouse only, and only
 * for the eye: the links say themselves where they go.
 */
export default function Cursor() {
  const dot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = dot.current!;
    if (!window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    let x = 0, y = 0, tx = 0, ty = 0, raf = 0, on = false;
    const step = () => {
      x += (tx - x) * 0.18;
      y += (ty - y) * 0.18;
      el.style.translate = `${x}px ${y}px`;
      raf = on || Math.abs(tx - x) + Math.abs(ty - y) > 0.5 ? requestAnimationFrame(step) : 0;
    };
    const look = (target: EventTarget | null) => {
      const label = target instanceof Element ? target.closest<HTMLElement>("[data-cursor]")?.dataset.cursor : undefined;
      if (label) {
        if (!on) [x, y] = [tx, ty]; // it opens where the mouse is
        el.firstElementChild!.textContent = label;
      }
      on = !!label;
      el.toggleAttribute("data-on", on);
      if (on && !raf) raf = requestAnimationFrame(step);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      [tx, ty] = [e.clientX, e.clientY];
      look(e.target);
    };
    // the page moves under a mouse that rests
    const scroll = () => on && look(document.elementFromPoint(tx, ty));
    const leave = () => look(null);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("scroll", scroll, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("scroll", scroll);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);
  return (
    <div ref={dot} aria-hidden className="cursor">
      <span />
    </div>
  );
}
