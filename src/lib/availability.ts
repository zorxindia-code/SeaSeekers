import { dayLabel, timeLabel } from "@/lib/booking";

// Whether a yacht can be taken out today, in the words the website and the chat both show it in.
//
// A yacht is out while a booking of it is running, and it is booked for the day once nothing worth sailing is left
// after it comes back. The crew can also take one off the water themselves (Boat status in the admin panel), and that
// comes first: a boat under repair is not offered, however empty the day looks.

/** how much of a day must be left for the yacht to be worth offering: shorter than this and the day is gone */
export const LEAST_HOURS = 1;
/** nobody sets off after this, so the day ends here */
export const DAY_ENDS = 22 * 60;

export type BoatState =
  /** free to book today */
  | "free"
  /** asked for today, and the crew has not confirmed it yet: it may still be yours, or it may not */
  | "held"
  /** out on the water now, back at `until` */
  | "out"
  /** nothing left of today */
  | "full"
  /** the crew have her in for repair */
  | "fixing"
  /** the crew has taken it off the water: under repair, or not shown */
  | "off";

/**
 * `from` and `until` are the hours in question: when she goes out and when she is back. They are on a free yacht
 * too, when the day is hers only up to a point — the crew have confirmed a trip for later, and saying so is what
 * keeps the website and the admin panel telling the same story. `next` is the next day she is out, for a yacht with
 * nothing booked today at all.
 */
export type Availability = { state: BoatState; from?: string; until?: string; next?: string };

/** "4:00 PM – 7:00 PM", or one of the two alone when the other is not known */
export const hoursLine = (from?: string, until?: string) =>
  from && until ? `${timeLabel(from)} – ${timeLabel(until)}` : timeLabel(from || until || "");

/** What each state is called where someone is choosing a yacht */
export const STATE_LABEL: Record<BoatState, string> = {
  free: "Available today",
  held: "Waiting for confirmation",
  out: "Out on the water",
  full: "Booked for today",
  fixing: "Under maintenance",
  off: "Not available",
};

/** The longer line, under the label: what it means for someone trying to book */
export function stateNote({ state, from, until, next }: Availability) {
  if (state === "free") {
    if (from) return `Booked ${hoursLine(from, until)} today; free before that`;
    return next ? `Free to book today; next out on ${dayLabel(next)}` : "Free to book today";
  }
  if (state === "held")
    return from ? `Someone has asked for ${hoursLine(from, until)} today; our captain is confirming it` : "Someone has asked for her today; our captain is confirming it";
  if (state === "out") return until ? `Back at ${timeLabel(until)}; book from then or another day` : "Back later today";
  if (state === "full") return "Taken for the rest of today — choose another day";
  if (state === "fixing") return "In for repair; our captain will tell you when she is back";
  return "Not taking bookings just now";
}

/** "16:00" → minutes since midnight; -1 when it is not a time */
export const minutesOf = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return Number.isInteger(h) && Number.isInteger(m) ? h * 60 + m : -1;
};

/** minutes since midnight → "16:00"; a day's worth or more stays at the end of the day */
export const clockOf = (mins: number) => `${String(Math.min(23, Math.floor(mins / 60))).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

/** The trips of one yacht today, run together where they touch, in the order they are sailed */
export function busyToday(trips: { time: string; hours: number }[]) {
  const spans = trips
    .map(({ time, hours }) => [minutesOf(time), minutesOf(time) + Math.round(hours * 60)] as const)
    .filter(([from]) => from >= 0)
    .sort((a, b) => a[0] - b[0]);
  const run: [number, number][] = [];
  for (const [from, to] of spans) {
    const last = run[run.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else run.push([from, to]);
  }
  return run;
}

/** A trip of today, and whether the crew have said yes to it yet */
export type Trip = { time: string; hours: number; confirmed: boolean };

/**
 * How a yacht stands right now. The crew's word is what settles a booking, so a trip they have confirmed and one
 * only asked for count differently:
 *
 * - out: a confirmed trip is running now; she is back at `until`.
 * - full: what is left of today, after the confirmed trips, is too short to sail.
 * - held: somebody has asked for her today and the crew has not confirmed it yet. She is neither free nor taken —
 *   saying so is what keeps two people from both booking the same hours and one of them being turned away later.
 * - free: nothing of today is spoken for.
 *
 * `now` and the trips are minutes of the same day, in Dubai.
 */
export function stateOf(trips: Trip[], now: number): Availability {
  const yes = busyToday(trips.filter((t) => t.confirmed));
  const inIt = yes.find(([from, to]) => now >= from && now < to);
  if (inIt) return { state: "out", until: clockOf(inIt[1]) };
  // the longest free stretch between now and the end of the day, counting only what the crew have confirmed
  let most = 0;
  let at = now;
  for (const [from, to] of yes) {
    if (to <= now) continue;
    most = Math.max(most, from - at);
    at = Math.max(at, to);
  }
  most = Math.max(most, DAY_ENDS - at);
  if (most < LEAST_HOURS * 60) return { state: "full" };
  // asked for but not yet confirmed: the earliest of those that has not already passed
  const asked = busyToday(trips.filter((t) => !t.confirmed)).find(([, to]) => to > now);
  if (asked) return { state: "held", from: clockOf(asked[0]), until: clockOf(asked[1]) };
  // free, but the crew have her out later today: the hours are named, so nobody reads "available" as the whole day
  const later = yes.find(([, to]) => to > now);
  if (later) return { state: "free", from: clockOf(later[0]), until: clockOf(later[1]) };
  return { state: "free" };
}
