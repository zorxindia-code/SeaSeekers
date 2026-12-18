import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

/**
 * The scenes of the home page, tied to the scroll (called by MotionRoot, inside its gsap context; not with reduced
 * motion). Every piece is complete and readable in the page itself; a scene only moves it.
 *  data-scene="window"    a picture opens from a small window to its whole frame
 *  data-scene="drift"     a picture moves slower than the page
 *  data-scene="strips"    the tours unroll one after another, from below and from above in turn, their pictures settle
 *                         from a zoom and their names rise; then the first one opens wide. Every time they are scrolled to. Stacked (phones and
 *                         tablets), each comes when it is scrolled to
 *  data-scene="rise"      the children rise one after another, once
 *  data-scene="flow"      a running row (.marquee) speeds up and leans with the scroll
 */
export function scenes() {
  const all = (name: string) => gsap.utils.toArray<HTMLElement>(`[data-scene="${name}"]`);

  all("window").forEach((el) => {
    const tl = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: el, start: "top 85%", end: "center 52%", scrub: 0.4 } });
    tl.fromTo(el.querySelector("[data-pic]"), { clipPath: "inset(32% 32% 32% 32% round 20px)" }, { clipPath: "inset(0% 0% 0% 0% round 20px)", ease: "power1.inOut" }, 0);
    tl.fromTo(el.querySelector("img"), { scale: 1.5 }, { scale: 1 }, 0);
  });

  all("drift").forEach((el) =>
    gsap.fromTo(
      el.querySelector("[data-pic]"),
      { yPercent: -9, scale: 1.2 },
      { yPercent: 9, scale: 1.2, ease: "none", scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true } },
    ),
  );

  const once = (el: HTMLElement, from: gsap.TweenVars, to: gsap.TweenVars) =>
    gsap.fromTo(el.children, from, { ...to, stagger: 0.09, scrollTrigger: { trigger: el, start: "top 82%", once: true } });
  all("strips").forEach((el) => {
    const strips = [...el.children] as HTMLElement[];
    const wide = window.innerWidth >= 1024;
    // a strip still rolled up counts as out of sight, so its lazy picture would not load in time
    ScrollTrigger.create({ trigger: el, start: "top 220%", once: true, onEnter: () => el.querySelectorAll("img").forEach((img) => (img.loading = "eager")) });

    const unroll = (tl: gsap.core.Timeline, li: HTMLElement, at: number, above: boolean) => {
      tl.fromTo(
        li,
        { clipPath: above ? "inset(0% 0% 100% 0% round 20px)" : "inset(100% 0% 0% 0% round 20px)" },
        { clipPath: "inset(0% 0% 0% 0% round 20px)", duration: 1.2, ease: "power3.inOut", clearProps: "clipPath" },
        at,
      );
      tl.fromTo(li.querySelector("img"), { scale: 1.45, yPercent: above ? -10 : 10 }, { scale: 1, yPercent: 0, duration: 1.8, ease: "power3.out", clearProps: "transform" }, at + 0.15);
      tl.fromTo(li.querySelector("[data-words]"), { y: 36, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, ease: "power3.out", clearProps: "transform,opacity" }, at + 0.8);
    };

    /** Plays on every visit, from either side; rolled up again only once it is fully out of sight */
    const eachVisit = (trigger: HTMLElement, start: string, fill: (tl: gsap.core.Timeline) => void) => {
      let tl: gsap.core.Timeline;
      const rollUp = () => {
        tl?.kill();
        tl = gsap.timeline({ paused: true });
        fill(tl); // made anew, it puts everything at its start
      };
      rollUp();
      const play = () => void tl.play();
      // in this order: a jump right past it shows and then hides it
      ScrollTrigger.create({ trigger, start, end: "bottom 10%", onEnter: play, onEnterBack: play });
      ScrollTrigger.create({ trigger, start: "top bottom", end: "bottom top", onLeave: rollUp, onLeaveBack: rollUp });
    };

    if (!wide) {
      strips.forEach((li) => eachVisit(li, "top 88%", (tl) => unroll(tl, li, li.offsetLeft > strips[0].offsetLeft ? 0.15 : 0, false)));
      return;
    }
    eachVisit(el, "top 70%", (tl) => {
      strips.forEach((li, i) => unroll(tl, li, i * 0.13, i % 2 === 1));
      // all equally narrow until they are there; letting go of the first, it opens by its own transition (globals.css)
      gsap.set(strips, { flexGrow: 1 });
      tl.set(strips, { clearProps: "flexGrow" }, 1.35);
    });
  });
  all("rise").forEach((el) => once(el, { y: 44, opacity: 0 }, { y: 0, opacity: 1, duration: 1, ease: "power3.out", clearProps: "transform,opacity" }));

  all("flow").forEach((el) => {
    const lean = gsap.quickTo(el, "skewX", { duration: 0.6, ease: "power3.out" });
    const rate = { now: 1 };
    const apply = () => el.querySelectorAll(".marquee-track").forEach((t) => t.getAnimations().forEach((a) => (a.playbackRate = rate.now)));
    ScrollTrigger.create({
      trigger: el,
      start: "top bottom",
      end: "bottom top",
      onUpdate: (self) => {
        const v = gsap.utils.clamp(-1, 1, self.getVelocity() / 3000);
        lean(v * -5);
        gsap.killTweensOf(rate);
        rate.now = 1 + Math.abs(v) * 5;
        apply();
        gsap.to(rate, { now: 1, duration: 1.2, ease: "power2.out", onUpdate: apply });
        gsap.delayedCall(0.12, () => lean(0));
      },
    });
  });
}
