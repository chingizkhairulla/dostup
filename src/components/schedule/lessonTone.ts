export function lessonTone(booked: number, capacity: number): "free" | "full" | "partial" {
  return booked === 0 ? "free" : booked >= capacity ? "full" : "partial";
}

// The dots under a day. A finished lesson is light gray whoever booked it; the ones going on
// or ahead keep their colour.
export const lessonDot = {
  free: "bg-red-300 dark:bg-red-400/70",
  partial: "bg-orange-300 dark:bg-orange-400/70",
  full: "bg-green-300 dark:bg-green-400/70",
  past: "bg-muted-foreground/30",
};
