"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/studio/ui";
import { toast } from "@/lib/notify";

/*
 * Booking alerts for the admin panel, and the bit that makes it an app.
 *
 * The panel is the same panel; this only adds to it:
 *   • it registers the service worker (public/admin-sw.js) for /admin alone, so the panel can be installed as an app;
 *   • the bell turns Web Push alerts on or off for this one browser, and can send a test;
 *   • when an alert arrives it sounds a short tone — a worker cannot make a sound, so the page does it. With the app
 *     closed the device plays its own notification sound instead; browsers give no way to choose that one.
 */

/** The push key is a public one (VAPID): the browser needs it to subscribe at all. */
type State = { ready: boolean; key: string; on: boolean };

/** base64url → the bytes the browser wants */
function keyBytes(base64url: string) {
  const base64 = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type Install = Event & { prompt: () => Promise<void> };

// The server renders no bell: what a browser can do is known only in the browser, and the page must match what the
// server sent until then.
const noChanges = () => () => {};
const useInBrowser = () =>
  useSyncExternalStore(
    noChanges,
    () => true,
    () => false,
  );

// one sound for the whole panel, made the first time it is allowed to (a browser makes no sound before a click)
let sound: AudioContext | null = null;

/** Two short notes, a little like a doorbell. No file to load, and it works offline. */
function chime() {
  try {
    sound ??= new AudioContext();
    if (sound.state === "suspended") void sound.resume();
    const at = sound.currentTime;
    for (const [i, hz] of [988, 1319].entries()) {
      const note = sound.createOscillator();
      const level = sound.createGain();
      note.type = "sine";
      note.frequency.value = hz;
      const from = at + i * 0.17;
      level.gain.setValueAtTime(0.0001, from);
      level.gain.exponentialRampToValueAtTime(0.35, from + 0.02);
      level.gain.exponentialRampToValueAtTime(0.0001, from + 0.42);
      note.connect(level).connect(sound.destination);
      note.start(from);
      note.stop(from + 0.45);
    }
  } catch {
    // a browser that will not make a sound is no reason to lose the alert itself
  }
}

export default function AdminAlerts() {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [install, setInstall] = useState<Install | null>(null);
  const [installed, setInstalled] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const inBrowser = useInBrowser();
  const supported = inBrowser && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const iOS = inBrowser && /iPad|iPhone|iPod/.test(navigator.userAgent);

  /** The browser's own subscription for this site, if it has one */
  const current = useCallback(async () => {
    const registration = await navigator.serviceWorker.ready;
    return registration.pushManager.getSubscription();
  }, []);

  // the worker, the tone, and whether this browser is already set up
  useEffect(() => {
    if (!supported) return;

    let alive = true;
    void (async () => {
      // the worker of /admin alone. It is served from the root because a worker may take no scope wider than its own
      // folder — from /admin it could never cover /admin itself, only what is under it.
      const worker = await navigator.serviceWorker.register("/admin-sw.js", { scope: "/admin", updateViaCache: "none" }).catch(() => null);
      if (!alive) return;
      setDenied(Notification.permission === "denied");
      setInstalled(window.matchMedia("(display-mode: standalone)").matches);
      if (!worker) return; // an old browser: the panel itself is untouched
      try {
        const subscription = await current();
        const answer = await fetch(`/api/studio/push?endpoint=${encodeURIComponent(subscription?.endpoint ?? "")}`);
        if (!answer.ok || !alive) return;
        setState((await answer.json()) as State);
      } catch {
        // nothing to say about alerts: the bell simply stays quiet
      }
    })();

    const heard = (event: MessageEvent) => {
      if (event.data?.seaseekers !== "booking") return;
      chime();
      toast.info(event.data.title ?? "New booking", event.data.body);
    };
    navigator.serviceWorker.addEventListener("message", heard);

    // A browser makes no sound until the person has touched the page once. The first click anywhere opens the sound,
    // so an alert that arrives later can be heard without anyone having pressed anything for it.
    const wake = () => {
      try {
        sound ??= new AudioContext();
        void sound.resume();
      } catch {
        // no sound on this device: the notification itself still arrives
      }
    };
    window.addEventListener("pointerdown", wake, { once: true });
    window.addEventListener("keydown", wake, { once: true });

    const offer = (event: Event) => {
      event.preventDefault(); // we ask in our own words, from the bell
      setInstall(event as Install);
    };
    window.addEventListener("beforeinstallprompt", offer);
    const done = () => (setInstall(null), setInstalled(true));
    window.addEventListener("appinstalled", done);

    return () => {
      alive = false;
      navigator.serviceWorker.removeEventListener("message", heard);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", done);
    };
  }, [supported, current]);

  // the panel closes on Escape or a click outside it
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  async function turnOn() {
    if (!state?.key) return;
    setBusy(true);
    try {
      // asked for inside the click, which is the only moment browsers allow it — and the moment sound is allowed too
      sound ??= new AudioContext();
      const allowed = await Notification.requestPermission();
      if (allowed !== "granted") {
        setDenied(allowed === "denied");
        toast.warning("Alerts are off", "Your browser did not allow notifications for this site.");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(state.key) }));
      const answer = await fetch("/api/studio/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });
      if (!answer.ok) throw new Error("not saved");
      setState({ ...state, on: true });
      chime();
      toast.success("Alerts are on", "A new booking will reach this device.");
    } catch {
      toast.error("That did not work", "We could not turn alerts on for this browser.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    try {
      const subscription = await current();
      if (subscription) {
        await fetch("/api/studio/push", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setState((was) => (was ? { ...was, on: false } : was));
      toast.info("Alerts are off", "This device will not be told about new bookings.");
    } catch {
      toast.error("That did not work", "We could not turn alerts off.");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    try {
      const answer = await fetch("/api/studio/push", { method: "PUT" });
      const result = (await answer.json()) as { sent?: number; devices?: number; gone?: number; refused?: number; statuses?: number[] };
      if (!answer.ok || !result.sent) throw new Error("none sent");
      // which of your browsers took it, said plainly: a device that took the alert and still shows nothing is a
      // device whose own settings are in the way, and that is worth knowing without reading any logs
      const all = result.devices ?? result.sent;
      const missed = all - result.sent;
      const why = result.statuses?.length ? ` (refused: ${result.statuses.join(", ")})` : result.gone ? " (one had been forgotten by its browser)" : "";
      toast.success(
        `Sent to ${result.sent} of ${all} ${all === 1 ? "device" : "devices"}`,
        missed > 0
          ? `${missed} did not take it${why}. Turn alerts off and on again on that device.`
          : "Every device took it. One that shows nothing is blocking it in its own settings.",
      );
    } catch {
      toast.error("Nothing was sent", "Turn alerts on for this browser first.");
    } finally {
      setBusy(false);
    }
  }

  if (!supported) return null;

  const on = Boolean(state?.on);
  const BTN =
    "w-full rounded-[0.7rem] px-3 py-2 text-[0.875rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:opacity-60";

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((was) => !was)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={on ? "Booking alerts are on" : "Booking alerts are off"}
        className="relative grid size-10 place-items-center rounded-full text-white/80 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-gold"
      >
        <Icon name={on ? "bell" : "bellOff"} className="size-5" />
        {on && <span aria-hidden className="absolute right-1.5 top-1.5 size-2 rounded-full bg-gold" />}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Booking alerts"
          className="absolute right-0 z-40 mt-2 w-72 rounded-[0.9rem] border border-white/10 bg-[#0c2c38] p-4 text-white shadow-[0_24px_60px_-20px_rgb(0_0_0/0.7)]"
        >
          <p className="text-[0.9375rem] font-medium">Booking alerts</p>

          {!state?.ready ? (
            <p className="mt-2 text-[0.8125rem] leading-relaxed text-white/60">
              Alerts are not set up on this server yet. The two push keys (VAPID) are missing from its settings.
            </p>
          ) : denied ? (
            <p className="mt-2 text-[0.8125rem] leading-relaxed text-white/60">
              {installed
                ? "This device is blocking notifications for the app. Long press the app's icon, open App info, allow Notifications, then come back here."
                : "This browser is blocking notifications for the site. Allow them in its site settings, then come back here."}
            </p>
          ) : (
            <>
              <p className="mt-2 text-[0.8125rem] leading-relaxed text-white/60">
                {on
                  ? "This device is told the moment a booking comes in, with a tone. Each device is turned on separately."
                  : "Be told the moment a booking comes in, even when the panel is closed. This device only."}
              </p>
              <div className="mt-3 space-y-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={on ? turnOff : turnOn}
                  className={`${BTN} ${on ? "border border-white/15 bg-white/8 hover:bg-white/14" : "bg-gold text-ink hover:bg-gold-light"}`}
                >
                  {busy ? "Working…" : on ? "Turn alerts off" : "Turn alerts on"}
                </button>
                {on && (
                  <button type="button" disabled={busy} onClick={test} className={`${BTN} border border-white/15 bg-transparent hover:bg-white/10`}>
                    Send a test alert
                  </button>
                )}
              </div>
            </>
          )}

          {/* the panel as an app on the home screen or the desktop */}
          {!installed && (
            <div className="mt-4 border-t border-white/10 pt-3">
              {install ? (
                <button
                  type="button"
                  onClick={async () => {
                    await install.prompt().catch(() => {});
                    setInstall(null);
                  }}
                  className={`${BTN} flex items-center justify-center gap-2 border border-white/15 bg-white/8 hover:bg-white/14`}
                >
                  <Icon name="install" className="size-4" />
                  Install the admin app
                </button>
              ) : (
                <p className="text-[0.8125rem] leading-relaxed text-white/55">
                  {iOS
                    ? "To get alerts on iPhone, open this in Safari, tap Share and then “Add to Home Screen”."
                    : "To keep it like an app, use your browser’s “Install” or “Add to Home screen”."}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
