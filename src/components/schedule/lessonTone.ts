export function lessonTone(booked: number, capacity: number): "free" | "full" | "partial" {
  return booked === 0 ? "free" : booked >= capacity ? "full" : "partial";
}

export const lessonDot = {
  // Light gray: an empty lesson should not stand out more than the coloured ones.
  free: "bg-muted-foreground/35",
  partial: "bg-orange-600 dark:bg-orange-400",
  full: "bg-green-700 dark:bg-green-400",
};
