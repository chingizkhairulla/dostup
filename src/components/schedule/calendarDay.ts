// One look for a day in every schedule calendar (buyer, seller, teacher; week and month).

type DayState = { selected: boolean; today: boolean; outside?: boolean };

/**
 * Only the chosen day is lit. Today is not: two lit days read as two chosen days. Today keeps
 * an orange number instead (calendarDayNumberClass).
 */
export function calendarDayClass({ selected, outside = false }: DayState): string {
  if (selected) return "border-primary/40 bg-primary/15 text-primary";
  if (outside) return "border-transparent bg-muted/10 text-muted-foreground/50 hover:bg-muted/30";
  return "border-border/40 bg-card text-foreground hover:bg-muted/60";
}

export function calendarDayNumberClass({ selected, today, outside = false }: DayState): string {
  if (selected || today) return "text-primary";
  return outside ? "" : "text-foreground";
}
