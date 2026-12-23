// The boats of each service, shared by the API, the admin panel, the SEO studio and the website

export const BOAT_STATUSES = ["AVAILABLE", "BOOKED", "MAINTENANCE", "HIDDEN"] as const;
export type BoatStatus = (typeof BOAT_STATUSES)[number];

export const BOAT_STATUS_LABEL: Record<BoatStatus, string> = {
  AVAILABLE: "Available",
  BOOKED: "Booked",
  MAINTENANCE: "Maintenance",
  HIDDEN: "Hidden",
};

/** What each status means, shown under the choice */
export const BOAT_STATUS_HINT: Record<BoatStatus, string> = {
  AVAILABLE: "Shown on the website and can be chosen when booking",
  BOOKED: "Not shown on the website for now",
  MAINTENANCE: "Not shown on the website while it is repaired",
  HIDDEN: "Never shown on the website",
};

/** Only these are shown to visitors */
export const isOnWebsite = (status: BoatStatus) => status === "AVAILABLE";

export type BoatRow = {
  id: string;
  /** "" when its service was deleted: the boat is under no service */
  serviceSlug: string;
  name: string;
  description: string;
  /** the main photo: the first of `photos` */
  photo: string;
  /** every photo, the main one first */
  photos: string[];
  length: string;
  capacity: number;
  pricePerHour: number;
  status: BoatStatus;
  sortOrder: number;
};

/** What a visitor sees of a boat */
export type PublicBoat = Omit<BoatRow, "status" | "sortOrder" | "serviceSlug">;

/** A boat a booking may choose, and how many people it takes. 0 seats: nobody has said, so nothing is refused. */
export type Bookable = { name: string; seats: number };

/**
 * How many people a booking may be for: the seats of the boat they chose, or — with no boat chosen — those of the
 * roomiest one, which is the most the service can take at all. 0 means no limit was ever set, and nothing is refused.
 */
export function seatsFor(boats: Bookable[], yacht: string): number {
  const chosen = yacht ? boats.find((b) => b.name === yacht) : undefined;
  if (chosen) return chosen.seats;
  return boats.length ? Math.max(...boats.map((b) => b.seats)) : 0;
}
