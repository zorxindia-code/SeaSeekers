"use client";

import { useEffect, useMemo, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export type FilmCaption = { lines: [string, string]; from: number; to: number };

type Props = {
  /** Number of frames. Each folder holds them as film.bin + film.json, and as stills 001.avif / 001.webp … */
  frames: number;
  /** The frame to show at even steps of the scroll, first to last: more scroll where the camera is fast */
  pace: number[];
  /** Folder with full 16:9 frames, and one with a 3:4 centre crop for portrait phones */
  src: { lg: string; sm: string };
  captions: FilmCaption[];
  intro?: React.ReactNode;
  /** Scroll distance for the whole film, in viewport heights */
  length?: number;
  /** Keep the film running for the last 100vh while the next section slides over it */
  overlap?: boolean;
};

/** film.json, written by scripts/export-hero-film.mjs: the pieces of film.bin, in the order they are stored */
type FilmIndex = { codec: string; width: number; height: number; gop: number; order: number[]; sizes: number[] };

/** Seconds the words wait once the curtain starts to open */
const CURTAIN = 0.5;

const pad = (n: number) => String(n).padStart(3, "0");

/** A short fingerprint of a film's index: its .bin is asked for under it, so browsers may keep the .bin for a year */
const fingerprint = (text: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};

/** The stills are every second frame: STEP in scripts/export-hero-one.mjs */
const STILLS = 2;

/** Screens no wider than the 3:4 crop, so it covers them at full source height */
const PORTRAIT = "(max-width: 767px) and (max-aspect-ratio: 3/4)";

/** Size of the full film (SIZE in scripts/export-hero-one.mjs); one film for every screen, cropped to cover it */
const FILM = { lg: { w: 1920, h: 1080 }, sm: { w: 1920, h: 1080 } };

/**
 * Scroll-scrubbed film drawn to a canvas, so the camera moves exactly with the scroll in both directions (smooth on
 * iOS too, unlike seeking a <video>). The frames come from the device's video decoder through WebCodecs, which costs
 * next to no processor time; browsers without it get the same film as still pictures.
 * A light version of the film (preview.bin) comes first, so it runs smoothly almost at once; the full one takes its place.
 */
export default function ScrollFilm({ frames, pace: givenPace, src, captions: given, intro, length = 6, overlap = false }: Props) {
  // the same values in a new array are no reason to take the pin down and put it up again
  const paceKey = givenPace.join();
  const pace = useMemo(() => paceKey.split(",").map(Number), [paceKey]);
  const key = JSON.stringify(given);
  const captions = useMemo(() => JSON.parse(key) as FilmCaption[], [key]);
  const root = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hasIntro = Boolean(intro);
  // settled once the curtain starts to open: the words wait for it
  const opened = useRef<{ promise: Promise<void>; resolve: () => void }>(null!);
  if (!opened.current) {
    let resolve = () => {};
    const promise = new Promise<void>((r) => (resolve = r));
    opened.current = { promise, resolve };
  }

  // Curtain: two dark panels part, up and down, to open on the film. GSAP, not CSS: moving the section into its pin
  // would start a CSS animation over
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const panels = el.querySelectorAll(".sf-curtain");
    const wheel = el.querySelector(".sf-wheel");
    // while this mark is on the page (app/page.tsx), the bar and the buttons at the edge are not there: the wheel on
    // the dark is all there is. Taking it off brings them in.
    const show = () => document.querySelector("[data-curtain]")?.removeAttribute("data-curtain");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.set([panels, wheel?.parentElement], { autoAlpha: 0 });
      show();
      opened.current.resolve();
      return;
    }
    // the ship's wheel turns while the first picture loads: at least a moment, so it reads, and never past 4 s
    const spin = gsap.to(wheel, { rotation: 360, duration: 2.4, ease: "none", repeat: -1 });
    const img = el.querySelector("img");
    const loaded = new Promise<void>((done) => {
      if (!img || img.complete) return done();
      img.addEventListener("load", () => done(), { once: true });
      img.addEventListener("error", () => done(), { once: true });
    });
    const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
    let tl: gsap.core.Timeline | undefined;
    let gone = false;
    Promise.all([Promise.race([loaded, wait(4000)]), wait(1200)]).then(() => {
        if (gone) return;
        tl = gsap
          .timeline()
          .to(wheel, { autoAlpha: 0, scale: 0.8, duration: 0.4, ease: "power2.in" })
          .add(() => {
            opened.current.resolve();
            show(); // the bar comes down and the buttons come in while the panels part
          })
          .to(panels, { yPercent: (i: number) => (i ? 100 : -100), duration: 1.3, ease: "expo.inOut" }, "-=0.1")
          .set([panels, wheel?.parentElement], { autoAlpha: 0 })
          .add(() => spin.kill());
    });
    return () => {
      gone = true;
      spin.kill();
      tl?.kill();
      show(); // left before it opened: nothing of the website stays hidden on the page gone to
    };
  }, []);

  // The words rise once, after their fonts are there and the section is in its pin (globals.css .sf-ready)
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let done = false, raf = 0;
    const start = performance.now();
    const ready = () => {
      if (done) return;
      const pinned = el.parentElement?.classList.contains("pin-spacer");
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // a pin that never comes, or a font, holds them back no longer than 2.5 s
      if (!pinned && !still && performance.now() - start < 2500) {
        raf = requestAnimationFrame(ready);
        return;
      }
      done = true;
      opened.current.promise.then(() => !gone && rise(still));
    };
    let gone = false;
    const rise = (still: boolean) => {
      const words = el.querySelector(".hero-words");
      if (words && !still) {
        const name = words.querySelector(".hero-name");
        if (name) gsap.fromTo(name, { yPercent: 105 }, { yPercent: 0, duration: 1.5, ease: "expo.out", delay: CURTAIN });
        gsap.fromTo(
          [...words.children].slice(1),
          { autoAlpha: 0, y: 24 },
          { autoAlpha: 1, y: 0, duration: 1.4, ease: "expo.out", stagger: 0.15, delay: CURTAIN + 0.05, clearProps: "transform" },
        );
      }
      el.classList.add("sf-ready");
    };
    const late = setTimeout(ready, 2500);
    document.fonts.ready.then(ready, ready);
    return () => {
      done = gone = true;
      cancelAnimationFrame(raf);
      clearTimeout(late);
    };
  }, []);

  useEffect(() => {
    const el = root.current;
    const canvas = canvasRef.current;
    if (!el || !canvas) return;
    const ctx2d = canvas.getContext("2d"); // see-through until the first frame, so the poster shows
    if (!ctx2d) return;

    const portrait = window.matchMedia(PORTRAIT);
    let blobs: (Blob | undefined)[] = []; // downloaded frames, still compressed
    let bitmaps = new Map<number, ImageBitmap>(); // decoded frames around the playhead, ready to draw
    let decoding = new Set<number>();
    let current = 0;
    let heading = 1; // which way the playhead last moved
    let visible = true;
    let batch = 0; // bumped to abandon work in flight (rotation, unmount)
    let aborter = new AbortController();
    let ext = "webp"; // the stills are WebP only (scripts/export-hero-one.mjs)
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const thrifty = Boolean(net?.saveData || (net?.effectiveType && net.effectiveType !== "4g")); // the light film will do

    // ---- drawing: cover-fit like object-fit: cover, at most once per screen refresh.
    // A frame lasts some 20px of scroll, which shows as steps when scrolling slowly. So while the film moves
    // slowly the next frame fades in over this one; at rest it always settles on one clean frame.
    const playhead = { at: 0, f: 0 }; // how far through the scroll, and the frame that belongs there
    let dirty = true;
    let lastF = 0;
    let rest = 1; // 0 while moving → 1 once still
    const size = () => {
      // never more pixels than the film has: the browser scales the finished picture up for free. On phones a canvas at
      // the screen's own density would be 2-3x the film's pixels, filled every frame for no extra sharpness
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      const film = upright() ? FILM.sm : FILM.lg;
      const scale = Math.min(window.devicePixelRatio || 1, film.w / cw, film.h / ch);
      const w = Math.round(cw * scale), h = Math.round(ch * scale);
      if (w === canvas.width && h === canvas.height) return; // setting it clears the picture
      canvas.width = w;
      canvas.height = h;
      paint();
      upgrade(); // a larger window may want the full film now
    };
    const upright = () => portrait.matches;
    /** The picture covers the screen, as object-fit: cover does */
    const put = (img: ImageBitmap, alpha: number) => {
      const cw = canvas.width, ch = canvas.height;
      const s = Math.max(cw / img.width, ch / img.height);
      const w = img.width * s, h = img.height * s;
      ctx2d.imageSmoothingQuality = s < 0.75 ? "high" : s > 1.1 ? "medium" : "low"; // near its own size the cheap way looks the same
      ctx2d.globalAlpha = alpha;
      ctx2d.drawImage(img, Math.round((cw - w) / 2), Math.round((ch - h) / 2), w, h);
    };
    const paint = () => {
      dirty = false;
      ctx2d.imageSmoothingEnabled = true; // resizing the canvas resets it
      // at the very top the poster, which is the first frame, is the better picture until the full film is there
      if (playhead.f < 0.02 && light) return ctx2d.clearRect(0, 0, canvas.width, canvas.height);
      // the nearest pictures there are on either side: while the film is still coming in they may lie a little apart
      let i = Math.floor(playhead.f), j = i + 1;
      while (i > playhead.f - 8 && !bitmaps.has(i)) i--;
      while (j < playhead.f + 8 && !bitmaps.has(j)) j++;
      const a = bitmaps.get(i), b = bitmaps.get(j);
      const part = (playhead.f - i) / (j - i);
      const mix = part + (Math.round(part) - part) * rest;
      // the nearest real frame, never two laid over each other: a blend shows as a double, soft picture while moving
      if (a && b) return put(mix < 0.5 ? a : b, 1);
      let best = -1;
      for (const k of bitmaps.keys()) if (best < 0 || Math.abs(k - current) < Math.abs(best - current)) best = k;
      const img = bitmaps.get(best);
      if (img) put(img, 1);
    };
    const draw = () => {
      dirty = true;
    };
    let slowFor = 0;
    let stride = 1; // decode every frame, or while rushing through only every 2nd or 4th
    const tick = (_time: number, delta: number) => {
      const speed = Math.abs(playhead.f - lastF);
      lastF = playhead.f;
      const step = speed > 2.6 ? 4 : speed > 1.1 ? 2 : 1;
      if (step >= stride) slowFor = 0;
      else slowFor += delta;
      // not back and forth while the speed wavers
      if (step > stride || slowFor > 160) {
        stride = step;
        slowFor = 0;
        pump();
      }
      lead = Math.min(upright() ? 14 : 24, Math.round(speed * 4)); // phones: fewer decoded frames held in graphics memory
      copySome(Math.ceil(speed) + 1);
      const was = rest;
      // quick moves need no in-between pictures; they would only blur
      if (speed > 1.2) rest = 1;
      else if (speed > 0.004) rest = Math.max(0, rest - delta / 120);
      else rest = Math.min(1, rest + delta / 220);
      if (rest !== was || speed > 0) dirty = true;
      if (dirty && visible) paint();
    };

    // ---- decoding: a window of frames around the playhead is kept decoded, mostly ahead of it
    const AHEAD = 11, BEHIND = 4;
    let lead = 0; // the faster it goes, the further ahead the next pictures are made
    const DECODERS = Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) >> 1)); // leave room for the page itself
    const inWindow = (i: number, slack = 0) => {
      const d = (i - current) * heading;
      return i === current || (visible && d <= AHEAD + lead + slack && d >= -BEHIND - slack);
    };

    // ---- the film: groups of `gop` frames, each starting on a key frame, decoded one group at a time
    type Units = (Uint8Array<ArrayBuffer> | undefined)[];
    let units: Units | null = null; // the pieces downloaded so far; null: using stills
    let gop = 4;
    let config: VideoDecoderConfig;
    let light = true; // playing the light version
    let full: { units: Units; gop: number; config: VideoDecoderConfig } | null = null; // downloaded, to be played from now on
    let soft = new Set<number>(); // pictures left from the light version
    const has = (i: number) => bitmaps.has(i) && !soft.has(i);
    let decoder: VideoDecoder | null = null;
    let waiting: VideoFrame[] = []; // decoded, not yet copied
    let allCopied: (() => void) | null = null;
    let copying = 0;
    let working = false;
    let failures = 0;
    let made = 0; // frames the decoder has handed back
    const openDecoder = () => {
      if (decoder && decoder.state !== "closed") return decoder; // the browser may take an idle one away
      const id = batch;
      decoder = new VideoDecoder({
        output: (frame) => {
          made++;
          const i = Math.round(frame.timestamp / 1000);
          if (id !== batch || has(i) || !(inWindow(i, gop) || !bitmaps.size)) return frame.close();
          waiting.push(frame);
        },
        error: () => {}, // flush() rejects as well
      });
      decoder.configure(config);
      return decoder;
    };
    const fitted = (w: number, h: number): ImageBitmapOptions | undefined => {
      const s = Math.max(canvas.width / w, canvas.height / h);
      return s < 0.9 ? { resizeWidth: Math.round(w * s), resizeHeight: Math.round(h * s), resizeQuality: "medium" } : undefined;
    };
    /**
     * Copies decoded frames for drawing, a few per screen refresh: a whole group at once makes the graphics chip miss
     * a refresh, which shows as a small hitch every few frames.
     */
    const copySome = (most: number) => {
      if (!bitmaps.has(current) && !bitmaps.has(current + heading)) most = waiting.length; // nothing to show yet: hurry
      while (most > 0 && waiting.length) {
        const frame = waiting.shift()!;
        const id = batch, i = Math.round(frame.timestamp / 1000);
        if (i % stride && i !== frames - 1 && bitmaps.size) {
          frame.close(); // rushing past: decoded only for the sake of the next one
          if (!waiting.length && !copying) allCopied?.();
          continue;
        }
        most--;
        copying++;
        createImageBitmap(frame, fitted(frame.displayWidth, frame.displayHeight))
          .then((img) => {
            if (id !== batch || has(i)) return img.close();
            bitmaps.get(i)?.close();
            soft.delete(i);
            bitmaps.set(i, img);
            draw();
          })
          .catch(() => {})
          .finally(() => {
            frame.close();
            copying--;
            if (!copying && !waiting.length) allCopied?.();
          });
      }
    };
    const dropWaiting = () => {
      waiting.forEach((frame) => frame.close());
      waiting = [];
      if (!copying) allCopied?.();
    };
    /** The next group worth decoding, and how many of its frames */
    const nextGroup = (): [number, number] | null => {
      if (!units) return null;
      const here = Math.floor(Math.min(frames - 1, Math.max(0, current + heading * Math.round(lead / 2))) / gop);
      const last = Math.floor((frames - 1) / gop);
      const reach = Math.ceil((AHEAD + lead) / gop) + 1;
      for (let d = 0; d <= reach; d++) {
        for (const g of d ? [here + d * heading, here - d * heading] : [here]) {
          if (g < 0 || g > last) continue;
          let n = 0;
          while (n < gop && units[g * gop + n]) n++;
          if (stride > 2) n = Math.min(n, 1); // rushing through: key frames will do
          for (let k = 0; k < n; k++) {
            const i = g * gop + k;
            if (i % stride && i !== frames - 1 && bitmaps.size) continue;
            if (inWindow(i) && !has(i)) return [g, n];
          }
        }
      }
      // not downloaded yet: the nearest key frame there is stands in
      if (!bitmaps.size) {
        for (let d = 0; d <= last; d++) {
          for (const g of [here - d, here + d]) if (g >= 0 && g <= last && units[g * gop]) return [g, 1];
        }
      }
      return null;
    };
    const work = async () => {
      if (working) return;
      working = true;
      const id = batch;
      try {
        for (;;) {
          if (full) {
            // between two groups: nothing is on its way that belongs to the light version
            ({ units, gop, config } = full);
            full = null;
            light = false;
            if (decoder && decoder.state !== "closed") decoder.close();
            decoder = null;
            soft = new Set(bitmaps.keys());
          }
          const next = nextGroup();
          if (!next || id !== batch) break;
          const [g, n] = next;
          const dec = openDecoder();
          made = 0;
          for (let k = 0; k < n; k++) {
            const timestamp = (g * gop + k) * 1000;
            dec.decode(new EncodedVideoChunk({ type: k ? "delta" : "key", timestamp, data: units![g * gop + k]! }));
          }
          await dec.flush();
          if (!made) throw new Error("no picture");
          if (waiting.length || copying) await new Promise<void>((done) => (allCopied = done));
          allCopied = null;
          if (id === batch && failures && bitmaps.size) failures = 0;
        }
      } catch {
        if (id === batch && ++failures > 3) {
          dropWaiting();
          units = full = null; // this device's decoder won't have it
          light = false;
          loadStills();
        }
      }
      working = false;
      if (id !== batch || (failures && units)) work();
    };

    const pump = () => {
      let nearest = -1; // stays whatever happens: something to show
      for (const i of bitmaps.keys()) if (nearest < 0 || Math.abs(i - current) < Math.abs(nearest - current)) nearest = i;
      for (const [i, img] of bitmaps) {
        if (i !== nearest && !inWindow(i, gop)) {
          img.close();
          bitmaps.delete(i);
          soft.delete(i);
        }
      }
      if (units) {
        work();
        return;
      }
      const wanted: number[] = [];
      for (let d = 0; d < frames && wanted.length < DECODERS; d++) {
        const near = d ? [current + d * heading, current - d * heading] : [current];
        for (const i of near) {
          if (!blobs[i] || (i % stride && i !== frames - 1 && bitmaps.size)) continue;
          // until the gaps are downloaded, the nearest frame there is stands in
          if (!inWindow(i) && (wanted.length || bitmaps.size)) continue;
          if (!bitmaps.has(i) && !decoding.has(i)) wanted.push(i);
        }
        if (d > AHEAD && (wanted.length || bitmaps.size)) break;
      }
      for (const i of wanted) if (decoding.size < DECODERS) decode(i);
    };
    const decode = async (i: number) => {
      const id = batch;
      const busy = decoding;
      busy.add(i);
      try {
        const img = await createImageBitmap(blobs[i]!);
        if (id !== batch) return img.close();
        bitmaps.set(i, img);
        if (Math.abs(i - current) <= 8 || bitmaps.size === 1) draw();
      } catch {
        blobs[i] = undefined; // damaged download: its neighbours stand in
      } finally {
        busy.delete(i);
      }
      if (id === batch) pump();
    };

    // ---- loading the film: its pieces arrive coarse to fine, and play as they come
    const load = async () => {
      const id = ++batch;
      dropWaiting();
      aborter.abort();
      aborter = new AbortController();
      const { signal } = aborter;
      if (decoder && decoder.state !== "closed") decoder.close();
      decoder = null;
      units = full = null;
      light = true;
      soft.clear();
      failures = 0;
      if (reduce || !("VideoDecoder" in window)) return loadStills();
      const dir = portrait.matches ? src.sm : src.lg; // phones held upright: the 3:4 centre crop, which covers them
      /** Reads one version of the film; `open` gets its pieces before they are there, `each` is told of every one */
      const read = async (name: string, priority: RequestPriority, open: (f: NonNullable<typeof full>) => void, each: (i: number) => void) => {
        // the index is always checked with the server (a few KB, usually a 304); the film under its fingerprint never is
        const text = await fetch(`${dir}/${name}.json`, { signal, cache: "no-cache" }).then((r) => r.text());
        const index: FilmIndex = JSON.parse(text);
        const film = {
          units: new Array(frames) as Units,
          gop: index.gop,
          config: { codec: index.codec, codedWidth: index.width, codedHeight: index.height, optimizeForLatency: true },
        };
        const { supported } = await VideoDecoder.isConfigSupported(film.config);
        if (!supported || index.order.length !== frames) throw new Error("not playable");
        const body = (await fetch(`${dir}/${name}.bin?v=${fingerprint(text)}`, { signal, priority })).body!.getReader();
        if (id !== batch) return null;
        open(film);
        let k = 0, filled = 0;
        let piece = new Uint8Array(index.sizes[0]);
        for (;;) {
          const { done, value } = await body.read();
          if (id !== batch) return null;
          if (done) return k === frames ? film : null;
          let from = 0;
          while (from < value.length && k < frames) {
            const part = value.subarray(from, from + piece.length - filled);
            piece.set(part, filled);
            filled += part.length;
            from += part.length;
            if (filled < piece.length) break;
            const i = index.order[k++];
            film.units[i] = piece;
            filled = 0;
            if (k < frames) piece = new Uint8Array(index.sizes[k]);
            each(i);
          }
        }
      };
      let asked = false;
      let lightSize = { w: Infinity, h: Infinity };
      upgrade = async () => {
        // the light version is as sharp as a canvas of its own size can show: the full one only for a larger one
        if (asked || thrifty || id !== batch || !units || Math.max(canvas.width / lightSize.w, canvas.height / lightSize.h) <= 1.05) return;
        asked = true;
        try {
          const film = await read("film", "low", () => {}, () => {});
          if (!film || id !== batch || !units) return;
          full = film;
          work();
        } catch {
          // the light version plays on
        }
      };
      try {
        await read(
          "preview",
          "auto",
          (film) => {
            bitmaps.forEach((img) => img.close());
            bitmaps = new Map();
            ({ units, gop, config } = film);
            lightSize = { w: film.config.codedWidth!, h: film.config.codedHeight! };
            // the full film downloads alongside (at low priority), not after: the soft light version shows for less time
            upgrade();
          },
          (i) => {
            if (units && (!bitmaps.size || inWindow(i))) work();
          },
        );
      } catch {
        if (id === batch && !units) loadStills();
      }
    };
    let upgrade: () => void = () => {};

    // ---- loading the stills: first frame (settles AVIF or WebP), then a coarse pass (every 8th), then fill in the gaps
    const order: number[] = [];
    for (let i = 8; i < frames; i += 8) order.push(i);
    if (!thrifty) for (let i = STILLS; i < frames; i += STILLS) if (i % 8) order.push(i);
    if ((frames - 1) % STILLS) order.push(frames - 1);
    const loadStills = async () => {
      const id = ++batch;
      light = false;
      soft.clear();
      aborter.abort();
      aborter = new AbortController();
      const { signal } = aborter;
      const dir = portrait.matches ? src.sm : src.lg; // phones held upright: the 3:4 centre crop, which covers them
      const get = async (i: number) => {
        const r = await fetch(`${dir}/${pad(i + 1)}.${ext}`, { signal });
        if (!r.ok) throw new Error(String(r.status));
        return r.blob();
      };
      let first: Blob | undefined;
      let poster: ImageBitmap | undefined;
      try {
        first = await get(0);
        poster = await createImageBitmap(first);
      } catch {
        if (id !== batch) return;
        if (ext === "avif") {
          ext = "webp"; // no AVIF support
          return loadStills();
        }
      }
      if (id !== batch) return poster?.close();
      // swap sets only once there is something to draw, so rotating never blanks the canvas
      bitmaps.forEach((img) => img.close());
      blobs = new Array(frames);
      bitmaps = new Map();
      decoding = new Set();
      blobs[0] = first;
      if (poster) bitmaps.set(0, poster);
      draw();
      if (reduce) return; // nothing moves: one frame is all it takes
      let next = 0;
      const lane = async () => {
        while (id === batch && next < order.length) {
          const i = order[next++];
          try {
            const blob = await get(i);
            if (id !== batch) return;
            blobs[i] = blob;
            if (Math.abs(i - current) <= AHEAD) pump();
          } catch {
            // missing frame or cancelled: its neighbours stand in
          }
        }
      };
      for (let c = 0; c < 6; c++) lane();
    };
    // The poster is the first frame, so the film can wait until everything the page opens with is there, or until it is
    // scrolled to
    const START = ["load", "wheel", "touchstart", "keydown", "scroll"] as const;
    const forgetStart = () => START.forEach((e) => window.removeEventListener(e, start));
    const start = () => {
      forgetStart();
      load();
      portrait.addEventListener("change", load);
    };
    if (document.readyState === "complete") start();
    else START.forEach((e) => window.addEventListener(e, start, { passive: true }));

    // only now: a sleeping ticker runs `tick` at once, and it uses everything defined above
    gsap.ticker.add(tick);
    size();
    const ro = new ResizeObserver(size);
    ro.observe(canvas);
    // once the film is out of sight only the frame on screen stays in memory
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      dirty = true;
      pump();
    });
    io.observe(el);
    const stop = () => {
      forgetStart();
      batch++;
      dropWaiting();
      aborter.abort();
      if (decoder && decoder.state !== "closed") decoder.close();
      gsap.ticker.remove(tick);
      portrait.removeEventListener("change", load);
      ro.disconnect();
      io.disconnect();
      bitmaps.forEach((img) => img.close());
      bitmaps.clear();
    };

    const caps = el.querySelectorAll<HTMLElement>(".sf-cap");
    if (reduce) {
      caps.forEach((c, i) => {
        const on = i === 0 && !hasIntro;
        c.style.opacity = on ? "1" : "0";
        c.style.visibility = on ? "visible" : "hidden";
      });
      return () => {
        stop();
      };
    }

    const tail = overlap ? 1 : 0; // last viewport: next section slides over the still-moving film
    const total = length + tail;

    const gctx = gsap.context(() => {
      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: {
          trigger: el,
          start: "top top",
          end: () => "+=" + el.offsetHeight * total, // in its own height (100lvh), as the wrapper below reserves it
          pin: true,
          scrub: true, // Lenis already eases the scroll; easing the film again on top would make it trail behind
          anticipatePin: 1,
          refreshPriority: 1, // measured before everything below it, whenever it was made
          invalidateOnRefresh: true,
        },
      });

      // Film runs across the whole pinned scroll, including the overlap tail
      tl.to(
        playhead,
        {
          at: 1,
          duration: total,
          onUpdate: () => {
            const step = playhead.at * (pace.length - 1);
            const n = Math.min(pace.length - 2, Math.floor(step));
            playhead.f = pace[n] + (pace[n + 1] - pace[n]) * (step - n);
            const i = Math.round(playhead.f);
            if (i !== current) {
              heading = i > current ? 1 : -1;
              current = i;
              pump();
            }
          },
        },
        0,
      );

      // The words only fade in and out: the film is the one thing that moves. autoAlpha: once faded out they are hidden,
      // so the phone neither paints nor composites their large soft shadows over the film
      if (hasIntro) tl.to(".sf-intro", { autoAlpha: 0, duration: 0.5 }, 0.1);

      // Captions: `from` / `to` are fractions of the film
      captions.forEach((c, i) => {
        tl.fromTo(caps[i], { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, c.from * total);
        if (c.to < 1) tl.to(caps[i], { autoAlpha: 0, duration: 0.4 }, c.to * total - 0.4);
      });
      tl.set({}, {}, total);
    }, el);

    return () => {
      stop();
      gctx.revert();
    };
  }, [frames, pace, src.lg, src.sm, captions, hasIntro, length, overlap]);

  return (
    // React-owned wrapper keeps GSAP's pin-spacer DOM move invisible to React. It is as tall as the pin will make it from the
    // start, or the next section would cover the hero until the scripts have run. In lvh, the tallest the screen gets: phones
    // grow the screen as their toolbars hide, and a film in svh would leave a band of page under it. Without scripts or motion nothing is pinned.
    <div style={{ "--film": `${(1 + length + (overlap ? 1 : 0)) * 100}lvh` } as React.CSSProperties} className="min-h-(--film) motion-reduce:min-h-0 noscript:min-h-0">
      <section ref={root} data-film className="relative h-[100lvh] overflow-hidden bg-[#244461] text-white">
        {/* poster until the first frame is decoded */}
        <picture>
          <source type="image/avif" srcSet={`${src.lg}/001.avif`} />
          <img src={`${src.lg}/001.webp`} alt="" fetchPriority="high" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
        </picture>
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full"
          role="img"
          aria-label="Aerial view of a white motor yacht cruising across the blue sea off Dubai, leaving a long white wake"
        />
        {/* just enough shade for the menu and the words; the picture itself stays clear */}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgb(0_0_0/0.45),transparent_24%,transparent_58%,rgb(0_0_0/0.5))]" />

        {intro && <div className="sf-intro absolute inset-0 will-change-[opacity]">{intro}</div>}

        {/* the curtain, opened by GSAP; not there without scripts or with reduced motion */}
        <div className="sf-curtain pointer-events-none absolute inset-x-0 top-0 z-10 h-1/2 bg-[#0b2a44] noscript:hidden motion-reduce:hidden" />
        <div className="sf-curtain pointer-events-none absolute inset-x-0 bottom-0 z-10 h-1/2 bg-[#0b2a44] noscript:hidden motion-reduce:hidden" />
        {/* loading: an old ship's wheel turns on the curtain until the first picture is there */}
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center noscript:hidden motion-reduce:hidden" role="status" aria-label="Loading">
          <svg className="sf-wheel h-24 w-24 text-white md:h-28 md:w-28" viewBox="-60 -60 120 120" fill="none" stroke="currentColor" aria-hidden="true">
            {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
              <g key={a} transform={`rotate(${a})`}>
                <line x1="0" y1="-8" x2="0" y2="-44" strokeWidth="4" strokeLinecap="round" />
                <rect x="-3.5" y="-57" width="7" height="15" rx="3.5" fill="currentColor" stroke="none" />
              </g>
            ))}
            <circle r="36" strokeWidth="6" />
            <circle r="30" strokeWidth="1.5" opacity="0.6" />
            <circle r="13" strokeWidth="3" />
            <circle r="6" fill="currentColor" stroke="none" />
          </svg>
        </div>

        {captions.map((c, i) => (
          <div
            key={i}
            className="sf-cap pointer-events-none absolute inset-0 flex will-change-[opacity] items-center justify-center bg-[radial-gradient(ellipse_55%_38%_at_center,rgb(4_22_30/0.5),transparent)] px-4 text-center"
            style={{ opacity: 0, visibility: "hidden" }}
          >
            <p className="serif text-[clamp(2.4rem,min(9.5vw,11svh),5.75rem)] leading-[1.05] [text-shadow:0_2px_30px_rgb(0_0_0/0.45)]">
              {c.lines[0]}
              <br />
              {c.lines[1]}
            </p>
          </div>
        ))}
      </section>
    </div>
  );
}
