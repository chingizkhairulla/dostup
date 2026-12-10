import { useState, type ReactNode } from "react";
import {
  addDays, addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format,
  isSameDay, isSameMonth, startOfMonth, startOfWeek,
} from "date-fns";
import { enUS, kk, ru } from "date-fns/locale";
import { Calendar, ChevronLeft, ChevronRight, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

const tones = {
  free: "bg-red-500",
  partial: "bg-orange-500",
  full: "bg-green-500",
};

export default function BuyerScheduleCalendar({
  today,
  entriesByDate,
  children,
}: {
  today: Date;
  entriesByDate: Map<string, { id: string; tone: keyof typeof tones }[]>;
  children: (date: string) => ReactNode;
}) {
  const { t, language } = useLanguage();
  const locale = { en: enUS, kk, ru }[language];
  const [mode, setMode] = useState<"week" | "month">("week");
  const [anchor, setAnchor] = useState(today);
  const [selected, setSelected] = useState<Date | null>(today);
  const start = mode === "week" ? startOfWeek(anchor, { weekStartsOn: 1 }) : startOfMonth(anchor);
  const end = mode === "week" ? endOfWeek(anchor, { weekStartsOn: 1 }) : endOfMonth(anchor);
  const days = eachDayOfInterval({
    start: startOfWeek(start, { weekStartsOn: 1 }),
    end: endOfWeek(end, { weekStartsOn: 1 }),
  });

  const period = mode === "month"
    ? format(start, "LLLL yyyy", { locale })
    : `${format(start, isSameMonth(start, end) ? "d" : "d MMM", { locale })} – ${format(end, "d MMM yyyy", { locale })}`;
  const dayTitle = selected
    ? `${t("bookingsFor")} ${format(selected, "d MMMM, EEEE", { locale })}`
    : "";
  const dayContent = selected ? children(format(selected, "yyyy-MM-dd")) : null;

  function movePeriod(direction: number) {
    setAnchor(mode === "week" ? addDays(start, direction * 7) : addMonths(start, direction));
    setSelected(null);
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Calendar className="h-4 w-4 text-primary" />
                {t("scheduleCalendar")}
              </CardTitle>
              <div className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5 text-xs text-muted-foreground">
                {(["week", "month"] as const).map((view) => (
                  <button
                    type="button"
                    key={view}
                    aria-pressed={mode === view}
                    className={cn("rounded-md px-2.5 py-1 font-medium transition-colors", mode === view ? "bg-background text-foreground shadow-sm" : "hover:text-foreground")}
                    onClick={() => {
                      if (mode === view) return;
                      setAnchor(selected ?? anchor);
                      setMode(view);
                      if (view === "month") setSelected(null);
                    }}
                  >
                    {t(view === "week" ? "scheduleWeek" : "scheduleMonth")}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex w-full items-center justify-center gap-1 sm:w-auto sm:gap-2">
              <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => movePeriod(-1)} aria-label={t("schedulePreviousPeriod")}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-[140px] text-center text-xs font-medium sm:text-sm" aria-live="polite">{period}</span>
              <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => movePeriod(1)} aria-label={t("scheduleNextPeriod")}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="px-3 pt-0 sm:px-6">
          <div className="mb-2 grid grid-cols-7 gap-1 text-center text-xs font-semibold capitalize text-muted-foreground sm:gap-2">
            {days.slice(0, 7).map((day) => <span key={day.toISOString()}>{format(day, "EEEEEE", { locale })}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {days.map((day) => {
              const date = format(day, "yyyy-MM-dd");
              const isSelected = !!selected && isSameDay(day, selected);
              const inPeriod = mode === "week" || isSameMonth(day, anchor);
              return (
                <button
                  key={date}
                  type="button"
                  aria-label={format(day, "PPP", { locale })}
                  aria-pressed={isSelected}
                  onClick={() => setSelected(mode === "week" && isSelected ? null : day)}
                  className={cn(
                    "flex min-h-14 flex-col items-center gap-1 rounded-xl border px-0.5 py-2 text-center text-sm font-semibold transition-colors sm:min-h-[68px] sm:px-2 sm:text-base",
                    isSelected ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : isSameDay(day, today) ? "border-primary/40 bg-primary/5 hover:bg-primary/10"
                        : inPeriod ? "border-border/40 bg-card hover:bg-muted/60"
                          : "border-transparent bg-muted/10 text-muted-foreground/50 hover:bg-muted/30",
                  )}
                >
                  {day.getDate()}
                  <span className="flex max-w-full flex-wrap justify-center gap-0.5" aria-hidden="true">
                    {entriesByDate.get(date)?.map(({ id, tone }) => (
                      <span key={id} className={cn("h-1 w-1 rounded-full sm:h-1.5 sm:w-1.5", tones[tone], isSelected && "ring-1 ring-white/90")} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
      {mode === "week" && selected && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="h-4 w-4 text-primary" />
              {dayTitle}
            </CardTitle>
          </CardHeader>
          <CardContent>{dayContent}</CardContent>
        </Card>
      )}
      <Dialog open={mode === "month" && !!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent hideCloseButton className="max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl" aria-describedby={undefined}>
          <DialogTitle>{dayTitle}</DialogTitle>
          {mode === "month" && dayContent}
        </DialogContent>
      </Dialog>
    </div>
  );
}
