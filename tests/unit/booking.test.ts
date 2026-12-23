import { describe, expect, it } from "vitest";
import {
  bookingMessage,
  canCancelOrder,
  canChangeOrder,
  canDeleteOrder,
  dayLabel,
  dubaiDay,
  endTime,
  HOURS,
  hoursLabel,
  likeText,
  MAX_GUESTS,
  pageNumber,
  spanLabel,
  STATUSES,
  STATUS_LABEL,
  time24,
  timeLabel,
} from "@/lib/booking";

describe("what is typed in a search", () => {
  it("is looked for as it is, never as a wildcard", () => {
    expect(likeText(" 50% off_now\\ ")).toBe("50\\% off\\_now\\\\");
    expect(likeText("a\0b")).toBe("ab");
    expect(likeText("' OR 1=1--")).toBe("' OR 1=1--"); // quotes are no danger: the database gets it as a value
  });
  it.each([
    [NaN, 1],
    [-5, 1],
    [0, 1],
    [2.7, 2],
    [Infinity, 1_000_000],
    [1e300, 1_000_000],
  ])("page %d → %d", (asked, page) => expect(pageNumber(asked)).toBe(page));
});

describe("hoursLabel", () => {
  it.each([
    [1, "1 hour"],
    [2, "2 hours"],
    [10, "10 hours"],
    [24, "Full day"],
  ])("%i → %s", (h, label) => expect(hoursLabel(h)).toBe(label));

  it("has a label for every choice in HOURS", () => {
    for (const h of HOURS) expect(hoursLabel(h)).toBeTruthy();
  });
});

describe("timeLabel", () => {
  it.each([
    ["00:00", "12:00 AM"],
    ["09:05", "9:05 AM"],
    ["12:00", "12:00 PM"],
    ["16:30", "4:30 PM"],
    ["23:59", "11:59 PM"],
  ])("%s → %s", (t, label) => expect(timeLabel(t)).toBe(label));

  it("returns anything that is not a time as it is", () => {
    expect(timeLabel("soon")).toBe("soon");
  });
});

describe("time24", () => {
  it.each([
    [12, 0, "AM", "00:00"],
    [12, 0, "PM", "12:00"],
    [4, 30, "PM", "16:30"],
    [9, 5, "AM", "09:05"],
  ] as const)("%i:%i %s → %s", (h, m, half, out) => expect(time24(h, m, half)).toBe(out));

  it("is the opposite of timeLabel", () => {
    for (const t of ["00:15", "07:45", "12:00", "18:20", "23:00"]) {
      const [clock, half] = timeLabel(t).split(" ");
      const [h, m] = clock.split(":").map(Number);
      expect(time24(h, m, half as "AM" | "PM")).toBe(t);
    }
  });
});

describe("dates", () => {
  it("dubaiDay gives the date in Dubai (UTC+4)", () => {
    expect(dubaiDay(new Date("2026-11-25T19:59:00Z"))).toBe("2026-11-25");
    expect(dubaiDay(new Date("2026-11-25T20:00:00Z"))).toBe("2026-11-26");
  });

  it("dayLabel writes the day out", () => {
    expect(dayLabel("2026-11-25")).toMatch(/^Wed,? 25 Nov 2026$/);
  });
});

describe("constants", () => {
  it("every status has a label", () => {
    for (const s of STATUSES) expect(STATUS_LABEL[s]).toBeTruthy();
  });
  it("allows up to 50 guests", () => expect(MAX_GUESTS).toBe(50));
});

describe("bookingMessage", () => {
  const base = {
    ref: "SS-1234",
    serviceTitle: "Yacht Rental",
    yacht: "48 ft",
    name: "Ali",
    email: "ali@example.com",
    phone: "+971 50 123 4567",
    date: "2026-11-25",
    time: "16:00",
    hours: 2,
    guests: 6,
    message: "Birthday",
  };

  it("lists every detail, one per line", () => {
    const text = bookingMessage("Sea Seakers", base);
    expect(text.split("\n")[0]).toBe("Hello Sea Seakers, I would like to book:");
    expect(text).toContain("Booking: SS-1234");
    expect(text).toContain("Yacht: 48 ft");
    expect(text).toMatch(/Date: Wed,? 25 Nov 2026, 4:00 PM/);
    expect(text).toContain("Duration: 2 hours");
    expect(text).toContain("Guests: 6");
    expect(text).toContain("Email: ali@example.com");
    expect(text).toContain("Message: Birthday");
  });

  it("leaves out yacht, email and message when they are empty", () => {
    const text = bookingMessage("Sea Seakers", { ...base, yacht: "", email: "", message: "" });
    expect(text).not.toContain("Yacht:");
    expect(text).not.toContain("Email:");
    expect(text).not.toContain("Message:");
    expect(text).not.toMatch(/\n{3,}/);
    expect(text.endsWith("Phone: +971 50 123 4567")).toBe(true);
  });
});

describe("what someone may do with a booking of their own", () => {
  it("a new booking is theirs to change, cancel or delete", () => {
    expect(canChangeOrder("NEW")).toBe(true);
    expect(canCancelOrder("NEW")).toBe(true);
    expect(canDeleteOrder("NEW")).toBe(true);
  });
  it("a confirmed trip is cancelled, never deleted: the crew is holding the boat", () => {
    expect(canDeleteOrder("CONFIRMED")).toBe(false);
    expect(canCancelOrder("CONFIRMED")).toBe(true);
    expect(canChangeOrder("CONFIRMED")).toBe(true);
  });
  it("once it is cancelled or over it can go, and there is nothing left to change", () => {
    for (const status of ["CANCELLED", "DONE"] as const) {
      expect(canDeleteOrder(status)).toBe(true);
      expect(canCancelOrder(status)).toBe(false);
      expect(canChangeOrder(status)).toBe(false);
    }
  });
  it("every status says what can be done with it", () => {
    for (const status of STATUSES) expect(typeof canDeleteOrder(status)).toBe("boolean");
  });
});

describe("when a trip comes back", () => {
  it.each([
    ["16:00", 3, "19:00"],
    ["09:30", 1, "10:30"],
    ["22:00", 4, "02:00"], // past midnight, round the clock
    ["09:00", 24, "09:00"], // a whole day ends where it began
  ])("%s for %i hours → %s", (start, hours, end) => expect(endTime(start, hours)).toBe(end));

  it("gives anything that is not a time back as it is", () => {
    expect(endTime("soon", 3)).toBe("soon");
  });
});

describe("the hours of a trip, as a guest reads them", () => {
  it("runs from the start to the end", () => expect(spanLabel("16:00", 3)).toBe("4:00 PM – 7:00 PM"));
  it("says a whole day is a whole day", () => expect(spanLabel("09:00", 24)).toBe("9:00 AM, for the whole day"));
});
