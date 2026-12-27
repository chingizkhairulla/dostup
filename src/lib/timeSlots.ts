// A lesson always starts on a whole hour counted from the block start:
// 50 min → 50 lesson + 10 break, 90 min → 90 lesson + 30 break.
export const getLessonCycleMinutes = (duration: number): number =>
  Math.max(60, Math.ceil(Math.max(1, duration) / 60) * 60);

// Splits [startMin, endMin) into lessons. The last lesson is cut short if the block ends earlier.
export const splitIntoLessons = (
  startMin: number,
  endMin: number,
  duration: number
): { start: number; end: number }[] => {
  const cycle = getLessonCycleMinutes(duration);
  const lessons: { start: number; end: number }[] = [];
  for (let cur = startMin; cur < endMin; cur += cycle) {
    lessons.push({ start: cur, end: Math.min(cur + duration, endMin) });
  }
  return lessons;
};

const MISSING_COLUMN_RE = /Could not find the '([^']+)' column of 'time_slots'/;

// Inserts slots and, if the database has not got an optional column yet
// (migration not applied), retries without that column instead of failing the whole save.
export async function sendSlotsDroppingMissingColumns<T>(
  slots: Record<string, unknown>[],
  send: (slots: Record<string, unknown>[]) => Promise<T>
): Promise<T> {
  let current = slots;
  const dropped = new Set<string>();
  for (;;) {
    try {
      return await send(current);
    } catch (error) {
      const column = MISSING_COLUMN_RE.exec(error instanceof Error ? error.message : String(error))?.[1];
      if (!column || dropped.has(column) || column === "date" || column === "start_time") throw error;
      dropped.add(column);
      console.warn(`time_slots has no "${column}" column, saving slots without it`);
      current = current.map(({ [column]: _omit, ...rest }) => rest);
    }
  }
}

export type SlotSettingField = "max_participants" | "title" | "description" | "image_url" | "location" | "lesson_link";

type SlotSettingValues = { [K in SlotSettingField]?: K extends "max_participants" ? number | null : string | null };

// What to change in a slot that already exists inside an edited block. Only the settings the
// seller touched, and only those that differ. Null when the slot is left as it is.
export function changedSlotSettings(
  slot: { start_time: string } & SlotSettingValues,
  block: {
    start: string;
    end: string;
    changed?: SlotSettingField[];
    maxParticipants?: number;
    title?: string;
    description?: string;
    imageUrl?: string;
    location?: string;
    lessonLink?: string;
  },
  booked: number,
): SlotSettingValues | null {
  const minutes = (time: string) => {
    const [h, m] = time.split(":").map(Number);
    return h * 60 + m;
  };
  const from = minutes(block.start);
  const until = minutes(block.end) <= from ? minutes(block.end) + 1440 : minutes(block.end);
  const start = minutes(slot.start_time);
  if (start < from || start >= until) return null;
  const values: Required<SlotSettingValues> = {
    // Never fewer places than students already booked.
    max_participants: Math.max(block.maxParticipants || 1, booked),
    title: block.title || null,
    description: block.description || null,
    image_url: block.imageUrl || null,
    location: block.location || null,
    lesson_link: block.lessonLink || null,
  };
  const updates = Object.fromEntries(
    (block.changed ?? [])
      .filter((field) => (slot[field] || null) !== values[field])
      .map((field) => [field, values[field]]),
  );
  return Object.keys(updates).length ? updates : null;
}

// The slot grid fitted to the screen: rows shrink a little first, then the last hours move under
// «Показать поздние часы», so the buttons below the grid are always in view.
export function fitGrid(available: number, hours: number, minRow: number, maxRow = 24): { rowHeight: number; hours: number } {
  const row = (h: number) => Math.min(maxRow, Math.floor(available / (h * 2)));
  if (row(hours) >= minRow) return { rowHeight: row(hours), hours };
  const shown = Math.min(hours, Math.max(1, Math.floor(available / (minRow * 2))));
  return { rowHeight: Math.max(minRow, row(shown)), hours: shown };
}
