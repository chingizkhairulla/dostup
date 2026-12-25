import { describe, expect, it } from "vitest";
import {
  buildSuggestions,
  fromInstant,
  moveStatus,
  slotInterval,
  slotsReplacedBy,
  timeToMinutes,
  toInstant,
  type FreeSlot,
  type SuggestionInput,
} from "../../supabase/functions/_shared/lessonMove";

const DAY = "2026-12-11";
const at = (time: string, date = DAY) => toInstant(date, time);
const iv = (s: string, e: string, date = DAY) => slotInterval(date, s, e);
const free = (id: string, s: string, e: string, date = DAY): FreeSlot => ({ id, ...iv(s, e, date) });

const original = iv("10:00", "11:00");
const now = at("08:00");

describe("time conversion", () => {
  it("round-trips platform time", () => {
    expect(fromInstant(at("10:30"))).toEqual({ date: DAY, time: "10:30" });
  });

  it("treats an end before the start as the next day", () => {
    const i = iv("23:30", "00:30");
    expect(i.end - i.start).toBe(60);
  });
});

describe("moveStatus", () => {
  const base = { original, busy: [], freeSlots: [], role: "teacher" as const, now };

  it("is 'same' when nothing changed", () => {
    expect(moveStatus({ ...base, candidate: original })).toBe("same");
  });

  it("refuses the past", () => {
    expect(moveStatus({ ...base, candidate: iv("07:00", "08:00") })).toBe("busy");
  });

  it("refuses another lesson's time for everyone", () => {
    const busy = [iv("11:00", "12:00")];
    expect(moveStatus({ ...base, busy, candidate: iv("10:30", "11:30") })).toBe("busy");
    expect(moveStatus({ ...base, busy, role: "student", candidate: iv("10:30", "11:30") })).toBe("busy");
    expect(moveStatus({ ...base, busy, candidate: iv("12:00", "13:00") })).toBe("free");
  });

  it("lets the teacher take part of a free slot, but not the student", () => {
    const freeSlots = [free("a", "11:00", "12:00")];
    const candidate = iv("10:30", "11:30");
    expect(moveStatus({ ...base, freeSlots, candidate })).toBe("free");
    expect(moveStatus({ ...base, freeSlots, role: "student", candidate })).toBe("busy");
  });

  it("lets the student replace a whole free slot", () => {
    const freeSlots = [free("a", "11:00", "12:00")];
    expect(moveStatus({ ...base, freeSlots, role: "student", candidate: iv("11:00", "12:00") })).toBe("free");
  });

  it("removes every free slot the lesson lands on", () => {
    const freeSlots = [free("a", "11:00", "12:00"), free("b", "12:00", "13:00"), free("c", "14:00", "15:00")];
    expect(slotsReplacedBy(iv("11:30", "12:30"), freeSlots).map((s) => s.id)).toEqual(["a", "b"]);
  });
});

describe("buildSuggestions", () => {
  const dayStart = toInstant(DAY, "00:00");
  const input: SuggestionInput = {
    dayStart,
    dayEnd: dayStart + 1440,
    original,
    busy: [],
    freeSlots: [],
    role: "teacher",
    now,
    workStart: timeToMinutes("09:00"),
    workEnd: timeToMinutes("21:00"),
  };
  const times = (list: { start: number; slotId: string | null }[]) =>
    list.map((s) => `${fromInstant(s.start).time}${s.slotId ? "*" : ""}`);

  it("understands working hours that go over midnight on the platform clock", () => {
    // 19:00-07:00 in Kazakhstan is the seller's day in New York.
    const night = { ...input, workStart: timeToMinutes("19:00"), workEnd: timeToMinutes("07:00"), original: iv("20:00", "21:00") };
    const list = times(buildSuggestions(night));
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((time) => time >= "19:00" || time < "07:00")).toBe(true);
  });

  it("adds the platform's own times up to three, earlier and later, an hour away", () => {
    const list = buildSuggestions(input);
    expect(list).toHaveLength(3);
    expect(times(list)).toEqual(["09:00", "11:00", "12:00"]);
  });

  it("keeps slots and adds own time until three", () => {
    const list = buildSuggestions({ ...input, freeSlots: [free("a", "15:00", "16:00")] });
    expect(times(list)).toEqual(["09:00", "11:00", "15:00*"]);
  });

  it("shows only the teacher's slots when there are three or more", () => {
    const freeSlots = [
      free("a", "13:00", "14:00"),
      free("b", "15:00", "16:00"),
      free("c", "22:00", "23:00"),
      free("d", "17:00", "17:30"),
    ];
    expect(times(buildSuggestions({ ...input, freeSlots }))).toEqual(["13:00*", "15:00*", "17:00*", "22:00*"]);
  });

  it("never shows the past, times too close to now, or other lessons", () => {
    const freeSlots = [free("past", "07:00", "08:00"), free("soon", "08:30", "09:30"), free("ok", "16:00", "17:00")];
    const busy = [iv("12:00", "14:00")];
    const list = buildSuggestions({ ...input, freeSlots, busy, now: at("07:45") });
    const shown = times(list);
    expect(shown).not.toContain("07:00*");
    expect(shown).not.toContain("08:30*");
    expect(shown).toContain("16:00*");
    for (const s of list) {
      expect(s.start).toBeGreaterThanOrEqual(at("08:45"));
      expect(s.start < at("14:00") && s.end > at("12:00")).toBe(false);
    }
  });

  it("hides from the student a slot that only partly fits next to another slot", () => {
    const freeSlots = [free("a", "13:00", "14:00"), free("b", "13:30", "14:30"), free("c", "16:00", "17:00")];
    const teacher = times(buildSuggestions({ ...input, freeSlots }));
    const student = times(buildSuggestions({ ...input, freeSlots, role: "student" }));
    expect(teacher).toContain("13:00*");
    expect(student).not.toContain("13:00*");
    expect(student).toContain("16:00*");
  });

  it("returns nothing when the whole day is taken", () => {
    const busy = [iv("00:00", "23:59")];
    expect(buildSuggestions({ ...input, busy })).toEqual([]);
  });
});
