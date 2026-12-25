import { afterEach, describe, expect, it } from "vitest";
import { convertSlotToUserTimezone, convertUserTimeToSlotTime, nowInTimezone, slotInMyTimezone } from "./timezones";

const SELLER = 7; // two hours ahead of Kazakhstan
const BUYER = 5;

describe("a slot between two time zones", () => {
  it("18:00-19:00 of a seller two hours ahead is 16:00-17:00 for a buyer in Kazakhstan", () => {
    const start = convertUserTimeToSlotTime("2026-12-28", "18:00", SELLER);
    const end = convertUserTimeToSlotTime("2026-12-28", "19:00", SELLER);
    expect([start.date, start.time.slice(0, 5), end.time.slice(0, 5)]).toEqual(["2026-12-28", "16:00", "17:00"]);
    const seen = [start, end].map((at) => convertSlotToUserTimezone(at.date, at.time, BUYER));
    expect(seen.map((at) => `${at.date} ${at.time.slice(0, 5)}`)).toEqual(["2026-12-28 16:00", "2026-12-28 17:00"]);
  });

  it("goes over midnight to the right day and back", () => {
    const saved = convertUserTimeToSlotTime("2026-12-28", "01:00", SELLER);
    expect([saved.date, saved.time.slice(0, 5)]).toEqual(["2026-12-27", "23:00"]);
    const back = convertSlotToUserTimezone(saved.date, saved.time, SELLER);
    expect([back.date, back.time.slice(0, 5)]).toEqual(["2026-12-28", "01:00"]);
  });
});

describe("the clock of the chosen zone", () => {
  afterEach(() => localStorage.clear());

  it("shows the wall-clock time of that zone, whatever the device has", () => {
    const now = nowInTimezone(SELLER, new Date("2026-12-28T20:30:00Z"));
    expect([now.getDate(), now.getHours(), now.getMinutes()]).toEqual([29, 3, 30]);
  });

  it("keeps the platform time for the default zone", () => {
    localStorage.setItem("app_user_timezone", "Asia/Almaty");
    expect(slotInMyTimezone("2026-12-28", "16:00:00")).toEqual({ date: "2026-12-28", time: "16:00" });
  });
});
