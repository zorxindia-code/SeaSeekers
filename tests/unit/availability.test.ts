import { describe, expect, it } from "vitest";
import { busyToday, clockOf, minutesOf, stateOf } from "@/lib/availability";

const at = (h: number, m = 0) => h * 60 + m;

describe("reading a time off a booking", () => {
  it.each([
    ["00:00", 0],
    ["16:30", 990],
    ["soon", -1],
  ])("%s → %i", (time, mins) => expect(minutesOf(time)).toBe(mins));
  it("writes minutes back as a clock", () => expect(clockOf(at(19, 5))).toBe("19:05"));
  it("keeps a trip that runs past midnight inside the day", () => expect(clockOf(at(25))).toBe("23:00"));
});

describe("the trips of one yacht today", () => {
  it("runs the ones that touch into a single stretch", () => {
    expect(busyToday([{ time: "09:00", hours: 3 }, { time: "12:00", hours: 2 }])).toEqual([[at(9), at(14)]]);
  });
  it("keeps the ones with a gap between them apart", () => {
    expect(busyToday([{ time: "15:00", hours: 2 }, { time: "09:00", hours: 1 }])).toEqual([[at(9), at(10)], [at(15), at(17)]]);
  });
  it("leaves out a booking with no proper time on it", () => {
    expect(busyToday([{ time: "", hours: 2 }])).toEqual([]);
  });
});

describe("how a yacht stands right now", () => {
  it("is free when nobody has her today", () => {
    expect(stateOf([], at(10))).toEqual({ state: "free" });
  });
  it("is out while a trip of hers is running, and says when she is back", () => {
    expect(stateOf([{ time: "09:00", hours: 3, confirmed: true }], at(10))).toEqual({ state: "out", until: "12:00" });
  });
  it("is free again once that trip is over and the day has room", () => {
    expect(stateOf([{ time: "09:00", hours: 3, confirmed: true }], at(13))).toEqual({ state: "free" });
  });
  it("is booked for the day when what is left is too short to sail", () => {
    expect(stateOf([{ time: "09:00", hours: 3, confirmed: true }], at(21, 30))).toEqual({ state: "full" });
  });
  it("sees the free hour between two trips", () => {
    expect(stateOf([{ time: "08:00", hours: 2, confirmed: true }, { time: "11:00", hours: 11, confirmed: true }], at(9))).toEqual({ state: "out", until: "10:00" });
    expect(stateOf([{ time: "08:00", hours: 2, confirmed: true }, { time: "11:00", hours: 11, confirmed: true }], at(10))).toEqual({ state: "free", from: "11:00", until: "22:00" });
  });
  it("is booked when back-to-back trips fill the rest of the day", () => {
    expect(stateOf([{ time: "08:00", hours: 4, confirmed: true }, { time: "12:00", hours: 10, confirmed: true }], at(12, 30))).toEqual({ state: "out", until: "22:00" });
  });
});

describe("a booking the crew has not confirmed yet", () => {
  const asked = (time: string, hours: number) => ({ time, hours, confirmed: false });

  it("holds the yacht without taking her, and says the hour asked for", () => {
    expect(stateOf([asked("16:00", 3)], at(10))).toEqual({ state: "held", from: "16:00", until: "19:00" });
  });
  it("still holds her while those hours are running: the crew has not said yes", () => {
    expect(stateOf([asked("09:00", 3)], at(10))).toEqual({ state: "held", from: "09:00", until: "12:00" });
  });
  it("lets her go once the hours asked for have passed", () => {
    expect(stateOf([asked("09:00", 2)], at(12))).toEqual({ state: "free" });
  });
  it("gives way to a confirmed trip that is running now", () => {
    expect(stateOf([asked("16:00", 3), { time: "09:00", hours: 3, confirmed: true }], at(10))).toEqual({ state: "out", until: "12:00" });
  });
  it("does not make the day full on its own", () => {
    expect(stateOf([asked("08:00", 14)], at(9))).toEqual({ state: "held", from: "08:00", until: "22:00" });
  });
});

describe("a yacht the crew have out later in the day", () => {
  it("is free, and says the hours she is gone", () => {
    expect(stateOf([{ time: "16:00", hours: 3, confirmed: true }], at(10))).toEqual({ state: "free", from: "16:00", until: "19:00" });
  });
  it("says nothing of hours already behind her", () => {
    expect(stateOf([{ time: "07:00", hours: 2, confirmed: true }], at(12))).toEqual({ state: "free" });
  });
  it("names the next of several, not the last", () => {
    expect(
      stateOf(
        [
          { time: "20:00", hours: 1, confirmed: true },
          { time: "16:00", hours: 2, confirmed: true },
        ],
        at(10),
      ),
    ).toEqual({ state: "free", from: "16:00", until: "18:00" });
  });
  it("gives way to hours only asked for, which are the ones in doubt", () => {
    expect(stateOf([{ time: "16:00", hours: 2, confirmed: false }], at(10))).toEqual({ state: "held", from: "16:00", until: "18:00" });
  });
});
