import { cn } from "@/lib/utils";

// One look for a day in every schedule calendar (buyer, seller, teacher; week and month).

type DayState = { selected: boolean; today: boolean; outside?: boolean };

export function calendarDayClass({ outside = false }: { outside?: boolean }): string {
  if (outside) return "border-transparent bg-muted/10 text-muted-foreground/50 hover:bg-muted/30";
  return "border-border/40 bg-card text-foreground hover:bg-muted/60";
}

/** The date sits in a circle: light orange for the chosen day, gray for today (as in the slot wizard). */
export function calendarDayNumberClass({ selected, today, outside = false }: DayState): string {
  return cn(
    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
    selected ? "bg-primary/20 text-primary" : today ? "bg-muted-foreground/15 text-foreground" : !outside && "text-foreground",
  );
}
