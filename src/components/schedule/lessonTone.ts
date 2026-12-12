export function lessonTone(booked: number, capacity: number): "free" | "full" | "partial" {
  return booked === 0 ? "free" : booked >= capacity ? "full" : "partial";
}

export const lessonDot = {
  free: "bg-muted-foreground",
  partial: "bg-orange-600 dark:bg-orange-400",
  full: "bg-green-700 dark:bg-green-400",
};
