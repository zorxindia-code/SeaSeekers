/** Buttons: lift and a soft shadow on hover, settle when pressed */
export const BTN =
  "inline-block cursor-pointer rounded-xl text-[0.9375rem] md:text-[1rem] transition-[translate,background-color,color,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_28px_-14px_rgb(0_0_0_/_0.6)] active:translate-y-0 active:shadow-none";

/** The main action: an outline that fills on hover */
export const BTN_GOLD = `${BTN} border border-(--accent) px-7 py-3 text-(--accent) hover:bg-(--accent) hover:text-(--bg)`;

/** Text links whose line draws itself back on hover */
export const LINK =
  "inline-block cursor-pointer bg-[linear-gradient(currentColor,currentColor)] bg-[length:100%_1px] bg-[position:0%_100%] bg-no-repeat pb-1 transition-[background-size] duration-500 hover:bg-[length:0%_1px]";

/** How a piece of the page comes in as it is scrolled to: <div data-aos="fade-up" data-aos-delay="120"> (see MotionRoot) */
export type Aos = "fade-up" | "fade-down" | "fade-left" | "fade-right" | "zoom-in";
