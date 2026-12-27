import { test } from "node:test";
import assert from "node:assert/strict";
import { changedSlotSettings, fitGrid, getLessonCycleMinutes, sendSlotsDroppingMissingColumns, splitIntoLessons } from "./timeSlots.ts";

test("lesson cycle rounds up to whole hours", () => {
  assert.equal(getLessonCycleMinutes(30), 60);
  assert.equal(getLessonCycleMinutes(50), 60);
  assert.equal(getLessonCycleMinutes(60), 60);
  assert.equal(getLessonCycleMinutes(90), 120);
  assert.equal(getLessonCycleMinutes(120), 120);
});

test("lessons start every cycle and leave a break until the next hour", () => {
  // 14:00–18:00 block, minutes from block start
  assert.deepEqual(splitIntoLessons(0, 240, 60), [
    { start: 0, end: 60 }, { start: 60, end: 120 }, { start: 120, end: 180 }, { start: 180, end: 240 },
  ]);
  assert.deepEqual(splitIntoLessons(0, 180, 50), [
    { start: 0, end: 50 }, { start: 60, end: 110 }, { start: 120, end: 170 },
  ]);
  assert.deepEqual(splitIntoLessons(0, 240, 90), [{ start: 0, end: 90 }, { start: 120, end: 210 }]);
  // the last lesson is cut by the block end
  assert.deepEqual(splitIntoLessons(0, 30, 60), [{ start: 0, end: 30 }]);
});

test("a missing optional column is dropped and the save retried", async () => {
  const sent: Record<string, unknown>[][] = [];
  const result = await sendSlotsDroppingMissingColumns(
    [{ date: "2026-10-13", start_time: "14:00:00", description: "x", title: "y" }],
    async (slots) => {
      sent.push(slots);
      if ("description" in slots[0]) throw new Error("Could not find the 'description' column of 'time_slots' in the schema cache");
      return "ok";
    }
  );
  assert.equal(result, "ok");
  assert.deepEqual(sent[1], [{ date: "2026-10-13", start_time: "14:00:00", title: "y" }]);
});

test("other errors are not swallowed", async () => {
  await assert.rejects(
    sendSlotsDroppingMissingColumns([{ date: "d" }], async () => { throw new Error("Forbidden"); }),
    /Forbidden/
  );
});

test("only touched settings of slots inside the block change", () => {
  const slot = { start_time: "10:00", max_participants: 1, title: "Own title" };
  const block = { start: "09:00", end: "12:00", maxParticipants: 5 };
  assert.deepEqual(changedSlotSettings(slot, { ...block, changed: ["max_participants"] }, 0), { max_participants: 5 });
  assert.equal(changedSlotSettings(slot, block, 0), null, "nothing touched");
  assert.equal(changedSlotSettings({ ...slot, max_participants: 5 }, { ...block, changed: ["max_participants"] }, 0), null, "already so");
  assert.equal(changedSlotSettings({ ...slot, start_time: "12:00" }, { ...block, changed: ["max_participants"] }, 0), null, "after the block");
  assert.deepEqual(changedSlotSettings({ ...slot, start_time: "23:30" }, { ...block, start: "23:00", end: "00:30", changed: ["title"] }, 0), { title: null });
});

test("a slot never gets fewer places than booked students", () => {
  const block = { start: "09:00", end: "12:00", maxParticipants: 1, changed: ["max_participants" as const] };
  assert.deepEqual(changedSlotSettings({ start_time: "10:00", max_participants: 5 }, block, 3), { max_participants: 3 });
});

test("the slot grid always fits: rows shrink first, then the last hours are cut", () => {
  assert.deepEqual(fitGrid(700, 12, 16), { rowHeight: 24, hours: 12 });
  assert.deepEqual(fitGrid(480, 12, 16), { rowHeight: 20, hours: 12 });
  for (const [space, hours, min] of [[241, 10, 20], [365, 12, 16], [330, 12, 16], [100, 12, 20]]) {
    const fit = fitGrid(space, hours, min);
    assert.ok(fit.hours * 2 * fit.rowHeight <= space && fit.rowHeight >= min && fit.hours < hours, JSON.stringify(fit));
  }
});
