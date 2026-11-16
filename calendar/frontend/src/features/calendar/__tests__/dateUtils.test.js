import { describe, expect, it } from "vitest";
import {
  addDays, addMonths, buildMonthWeeks, describeWhen, endOfMonth, formatClock, groupEventsByDay, rangeFor,
  startOfWeek, todayInCalendarZone,
} from "../dateUtils";

describe("timezone safety (tests run with TZ=America/Los_Angeles)", () => {
  it("the test process really is far from Dhaka", () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(480);
  });

  it("date arithmetic never shifts a day, even across US daylight-saving changes", () => {
    expect(addDays("2026-03-07", 1)).toBe("2026-03-08");
    expect(addDays("2026-03-08", 1)).toBe("2026-03-09");
    expect(addDays("2026-11-01", 1)).toBe("2026-11-02");
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-01");
    expect(endOfMonth("2026-02-10")).toBe("2026-02-28");
  });

  it("'today' is computed in Asia/Dhaka, not the browser zone", () => {
    // 20:00 UTC on 17 Oct is already 02:00 on the 18th in Dhaka (UTC+6)
    expect(todayInCalendarZone(new Date("2026-10-17T20:00:00Z"))).toBe("2026-10-18");
    expect(todayInCalendarZone(new Date("2026-10-17T17:59:00Z"))).toBe("2026-10-17");
  });
});

describe("month and week ranges", () => {
  it("October 2026 starts on a Thursday: four blank cells before the 1st (as in the design)", () => {
    const weeks = buildMonthWeeks("2026-10-13");
    expect(weeks[0].slice(0, 5)).toEqual([null, null, null, null, "2026-10-01"]);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
  });

  it("weeks start on Sunday and the API range matches the view", () => {
    expect(startOfWeek("2026-10-17")).toBe("2026-10-11");
    expect(rangeFor("week", "2026-10-17")).toEqual({ start: "2026-10-11", end: "2026-10-17" });
    expect(rangeFor("month", "2026-10-17")).toEqual({ start: "2026-10-01", end: "2026-10-31" });
  });
});

describe("placing events on days", () => {
  it("an all-day event lands on exactly its own day", () => {
    const map = groupEventsByDay([{ id: 1, start_date: "2026-10-17", end_date: "2026-10-17" }]);
    expect(Object.keys(map)).toEqual(["2026-10-17"]);
  });

  it("multi-day events appear on every day they cover; undated events never appear", () => {
    const map = groupEventsByDay([
      { id: 1, start_date: "2026-10-30", end_date: "2026-11-02" },
      { id: 2, start_date: null, end_date: null },
    ]);
    expect(Object.keys(map)).toEqual(["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
  });
});

describe("formatting", () => {
  it("formats clock times without Date objects", () => {
    expect(formatClock("00:05")).toBe("12:05 AM");
    expect(formatClock("15:00")).toBe("3:00 PM");
    expect(formatClock("12:30")).toBe("12:30 PM");
  });

  it("describes events for humans", () => {
    expect(describeWhen({ start_date: "2026-10-17", end_date: "2026-10-17", all_day: false, start_time: "15:00", end_time: "17:00" }))
      .toBe("Sat, 17 Oct · 3:00 PM – 5:00 PM");
    expect(describeWhen({ start_date: "2026-10-26", end_date: "2026-10-30", all_day: true })).toBe("Mon, 26 Oct – Fri, 30 Oct · All day");
    expect(describeWhen({ start_date: null })).toBe("Date not set yet");
  });
});
