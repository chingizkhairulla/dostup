import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { format, parseISO } from "date-fns";
import { enUS, kk, ru } from "date-fns/locale";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTimezone } from "@/contexts/TimezoneContext";
import { invokeApi } from "@/lib/sessionApi";
import { cn } from "@/lib/utils";
import HourMinutePicker from "@/components/schedule/HourMinutePicker";
import {
  PLATFORM_OFFSET_MIN,
  buildSuggestions,
  fromInstant,
  moveStatus,
  slotInterval,
  timeToMinutes,
  type FreeSlot,
  type Interval,
  type MoveRole,
  type Suggestion,
} from "../../../supabase/functions/_shared/lessonMove";

export type MoveLessonTarget = {
  // The teacher moves a slot; a student moves their booking.
  slotId?: string;
  bookingId?: string;
  // Slot time in the platform time zone, as stored.
  date: string;
  startTime: string;
  endTime: string;
};

type MoveContext = {
  role: MoveRole;
  original: Interval;
  busy: Interval[];
  freeSlots: FreeSlot[];
  workStart: string;
  workEnd: string;
  now: number;
};

const DELTAS = [15, 30, 60] as const;

const nowMinutes = () => Math.floor(Date.now() / 60000);

function dayStartOf(instant: number, offset: number): number {
  return Math.floor((instant + offset) / 1440) * 1440 - offset;
}

function useMoveContext(target: MoveLessonTarget | null, creds: Record<string, string>, dayStart: number | null) {
  return useQuery({
    queryKey: ["move-context", target?.slotId ?? null, target?.bookingId ?? null, dayStart],
    enabled: !!target && dayStart !== null,
    staleTime: 15_000,
    retry: false,
    queryFn: () =>
      invokeApi<MoveContext>("manage-bookings", {
        action: "move_context",
        ...creds,
        slotId: target?.slotId,
        bookingId: target?.bookingId,
        from: dayStart,
        to: (dayStart ?? 0) + 1440,
      }),
  });
}

function useDayLabel() {
  const { language } = useLanguage();
  const locale = { en: enUS, kk, ru }[language] ?? ru;
  return (date: string) => {
    const d = parseISO(date);
    if (language === "en") return format(d, "MMM d, EEE", { locale });
    const weekday = format(d, "EEEEEE", { locale });
    return `${format(d, "d MMM", { locale })}, ${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}`;
  };
}

export default function MoveLessonDialog({
  target,
  creds,
  onClose,
  onMoved,
}: {
  target: MoveLessonTarget | null;
  creds: Record<string, string>;
  onClose: () => void;
  // Refreshes the schedule; the window closes once it resolves, so the old time never flashes.
  onMoved: () => unknown;
}) {
  const { t } = useLanguage();
  const { timezone } = useTimezone();
  const queryClient = useQueryClient();
  const offset = Math.round(timezone.offset * 60);
  const dayLabel = useDayLabel();

  const original = useMemo(
    () => (target ? slotInterval(target.date, target.startTime, target.endTime, PLATFORM_OFFSET_MIN) : null),
    [target],
  );

  // The time the +/- buttons count from: the lesson's time, or a time picked later.
  const [base, setBase] = useState<Interval | null>(null);
  const [delta, setDelta] = useState<number | null>(null);
  const [back, setBack] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);

  useEffect(() => {
    setBase(original);
    setDelta(null);
    setBack(false);
    setSuggestionsOpen(false);
  }, [original]);

  const candidate = useMemo(() => {
    if (!base) return null;
    const shift = delta === null ? 0 : back ? -delta : delta;
    return { start: base.start + shift, end: base.end + shift };
  }, [base, delta, back]);

  const candidateDay = candidate ? dayStartOf(candidate.start, offset) : null;
  const changed = !!candidate && !!original &&
    (candidate.start !== original.start || candidate.end !== original.end);
  // The day is loaded as soon as the window opens, so each +/- or picked time is checked on the
  // spot instead of waiting for the server (the server checks again on «Готово»).
  const context = useMoveContext(target, creds, candidateDay);

  const status = useMemo(() => {
    if (!candidate || !original) return "same";
    if (!changed) return "same";
    if (context.isError) return "error";
    if (!context.data || context.isPlaceholderData) return "pending";
    return moveStatus({
      candidate,
      original,
      busy: context.data.busy,
      freeSlots: context.data.freeSlots,
      role: context.data.role,
      now: nowMinutes(),
    });
  }, [candidate, original, changed, context.data, context.isError, context.isPlaceholderData]);

  const move = useMutation({
    mutationFn: async (c: Interval) => {
      const start = fromInstant(c.start, PLATFORM_OFFSET_MIN);
      const end = fromInstant(c.end, PLATFORM_OFFSET_MIN);
      await invokeApi("manage-bookings", {
        action: "move_lesson",
        ...creds,
        slotId: target?.slotId,
        bookingId: target?.bookingId,
        newDate: start.date,
        newStart: start.time,
        newEnd: end.time,
      });
    },
    onSuccess: async () => {
      void queryClient.invalidateQueries({ queryKey: ["move-context"] });
      await onMoved();
      onClose();
    },
    onError: () => {
      toast.error(t("moveFailed"));
      context.refetch();
    },
  });

  if (!target || !original || !candidate || !base) {
    return <Dialog open={false} />;
  }

  const startLocal = fromInstant(candidate.start, offset);
  const endLocal = fromInstant(candidate.end, offset);
  const originalDay = dayStartOf(original.start, offset);
  const today = dayStartOf(nowMinutes(), offset);
  let dayLine: string | null = null;
  if (candidateDay !== originalDay && candidateDay !== null) {
    const label = dayLabel(startLocal.date);
    const diff = Math.round((candidateDay - today) / 1440);
    dayLine =
      diff === 0
        ? t("moveOnToday").replace("{date}", label)
        : diff === 1
          ? t("moveOnTomorrow").replace("{date}", label)
          : t("moveOnDate").replace("{date}", label);
  }

  const tone = status === "free" || status === "busy" ? status : "neutral";
  const rangeTone = {
    free: "bg-green-50 dark:bg-green-950/30",
    busy: "bg-red-50 dark:bg-red-950/30",
    neutral: "bg-muted/70",
  }[tone];
  const timeButton = cn(
    "min-w-[5.5rem] rounded-lg border-2 bg-muted bg-clip-padding px-3 py-1 text-center transition-colors hover:bg-background active:bg-background data-[state=open]:bg-background",
    tone === "free"
      ? "border-green-600 text-green-700 dark:border-green-500 dark:text-green-400"
      : tone === "busy"
        ? "border-red-500 text-red-600 dark:text-red-400"
        : "border-transparent text-foreground",
  );

  const setStart = (time: string) => {
    // A new start keeps the length; the day stays the one shown.
    const day = dayStartOf(candidate.start, offset);
    const start = day + timeToMinutes(time);
    setBase({ start, end: start + (candidate.end - candidate.start) });
    setDelta(null);
  };
  const setEnd = (time: string) => {
    let end = dayStartOf(candidate.start, offset) + timeToMinutes(time);
    if (end <= candidate.start) end += 1440;
    setBase({ start: candidate.start, end });
    setDelta(null);
  };

  const deltaLabel = (d: number) => {
    const sign = back ? "−" : "+";
    return d === 60 ? `${sign}${t("moveHour").replace("{n}", "1")}` : `${sign}${t("moveMinutes").replace("{n}", String(d))}`;
  };

  // No «Готово» while nothing is changed. Gray and disabled only while the new day is loading.
  const doneButton = "h-10 px-6 rounded-xl text-sm font-semibold transition-transform";
  const grayButton = cn(doneButton, "bg-muted text-muted-foreground");

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          hideCloseButton
          aria-describedby={undefined}
          overlayClassName="bg-black/25"
          className="w-[calc(100%-2rem)] max-w-md rounded-2xl p-5 gap-5 shadow-xl sm:p-6"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <div className="flex flex-wrap items-center justify-center gap-3">
            <DialogTitle className="text-lg font-semibold">{t("rescheduleLesson")}</DialogTitle>
            <div className="inline-flex rounded-full bg-muted p-0.5 text-xs">
              {[false, true].map((isBack) => (
                <button
                  key={String(isBack)}
                  type="button"
                  aria-pressed={back === isBack}
                  onClick={() => setBack(isBack)}
                  className={cn(
                    "h-7 px-3 rounded-full font-semibold transition-colors",
                    back === isBack ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {isBack ? t("moveBack") : t("moveForward")}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            {DELTAS.map((d) => {
              const disabled = back && base.start - d <= nowMinutes();
              const active = delta === d;
              return (
                <button
                  key={d}
                  type="button"
                  disabled={disabled}
                  aria-pressed={active}
                  onClick={() => setDelta(active ? null : d)}
                  className={cn(
                    "h-9 px-4 rounded-full border bg-clip-padding text-sm font-semibold transition-colors",
                    active
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                    disabled && "opacity-40 pointer-events-none",
                  )}
                >
                  {deltaLabel(d)}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col items-center gap-1.5">
            {dayLine && <span className="text-xs text-muted-foreground">{dayLine}</span>}
            <div
              data-testid="move-time"
              data-tone={tone}
              className={cn("flex items-center gap-2 rounded-xl p-1.5 text-2xl font-bold tabular-nums transition-colors", rangeTone)}
            >
              <HourMinutePicker
                value={startLocal.time}
                onChange={setStart}
                isDisabled={(time) => dayStartOf(candidate.start, offset) + timeToMinutes(time) <= nowMinutes()}
              >
                <button type="button" className={timeButton}>
                  {startLocal.time}
                </button>
              </HourMinutePicker>
              <span className="text-muted-foreground">–</span>
              <HourMinutePicker value={endLocal.time} onChange={setEnd}>
                <button type="button" className={timeButton}>
                  {endLocal.time}
                </button>
              </HourMinutePicker>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSuggestionsOpen(true)}
              className="h-10 px-4 rounded-xl border border-border bg-background bg-clip-padding text-sm font-semibold text-foreground transition-colors hover:bg-primary/10 hover:text-primary hover:border-primary/40"
            >
              {t("moveOtherTime")}
            </button>
            {status === "busy" ? (
              <button type="button" disabled className={grayButton}>
                {t("moveBusy")}
              </button>
            ) : status === "free" ? (
              <button
                type="button"
                disabled={move.isPending}
                onClick={() => move.mutate(candidate)}
                className={cn(doneButton, "bg-primary text-primary-foreground hover:scale-105 disabled:opacity-60 disabled:hover:scale-100")}
              >
                {t("moveDone")}
              </button>
            ) : status === "error" ? (
              <button
                type="button"
                onClick={() => void context.refetch()}
                title={t("moveTimeLoadFailed")}
                className="text-right text-xs text-muted-foreground underline"
              >
                {t("moveRetry")}
              </button>
            ) : status === "pending" ? (
              <button type="button" disabled className={grayButton}>
                {t("moveDone")}
              </button>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <MoveSuggestionsDialog
        open={suggestionsOpen}
        target={target}
        creds={creds}
        original={original}
        offset={offset}
        onClose={() => setSuggestionsOpen(false)}
        onPick={(s) => {
          setBase({ start: s.start, end: s.end });
          setDelta(null);
          setSuggestionsOpen(false);
        }}
      />
    </>
  );
}

function MoveSuggestionsDialog({
  open,
  target,
  creds,
  original,
  offset,
  onClose,
  onPick,
}: {
  open: boolean;
  target: MoveLessonTarget;
  creds: Record<string, string>;
  original: Interval;
  offset: number;
  onClose: () => void;
  onPick: (s: Suggestion) => void;
}) {
  const { t } = useLanguage();
  const dayLabel = useDayLabel();
  const today = dayStartOf(nowMinutes(), offset);
  const lessonDay = Math.max(dayStartOf(original.start, offset), today);
  const [day, setDay] = useState(lessonDay);

  // It always opens on the lesson's day.
  useEffect(() => {
    if (open) setDay(lessonDay);
  }, [open, lessonDay]);

  const context = useMoveContext(open ? target : null, creds, day);

  const list = useMemo(() => {
    if (!context.data) return null;
    return buildSuggestions({
      dayStart: day,
      dayEnd: day + 1440,
      original,
      busy: context.data.busy,
      freeSlots: context.data.freeSlots,
      role: context.data.role,
      now: nowMinutes(),
      workStart: timeToMinutes(context.data.workStart),
      workEnd: timeToMinutes(context.data.workEnd),
    });
  }, [context.data, day, original]);

  const dayDate = fromInstant(day, offset).date;
  const diff = Math.round((day - today) / 1440);
  const title = diff === 0 ? t("moveToday") : diff === 1 ? t("moveTomorrow") : dayLabel(dayDate);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        hideCloseButton
        aria-describedby={undefined}
        overlayClassName="bg-black/60"
        className="w-[calc(100%-2rem)] max-w-md rounded-2xl p-5 gap-4 shadow-xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">{t("moveOtherTime")}</DialogTitle>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            aria-label={t("movePrevDay")}
            disabled={day <= today}
            onClick={() => setDay(day - 1440)}
            className="h-9 w-9 flex items-center justify-center rounded-full border border-border bg-background bg-clip-padding text-foreground hover:bg-muted transition-colors disabled:text-muted-foreground/40 disabled:hover:bg-background"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="h-9 min-w-[7rem] px-4 flex items-center justify-center rounded-full border border-border bg-background bg-clip-padding text-sm font-semibold">{title}</span>
          <button
            type="button"
            aria-label={t("moveNextDay")}
            onClick={() => setDay(day + 1440)}
            className="h-9 w-9 flex items-center justify-center rounded-full border border-border bg-background bg-clip-padding text-foreground hover:bg-muted transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="app-scroll max-h-64 overflow-y-auto">
          {context.isError ? (
            <div className="py-4 text-center text-sm">
              <p role="status" className="text-muted-foreground">{t("moveTimeLoadFailed")}</p>
              <button type="button" onClick={() => void context.refetch()} className="mt-2 text-primary underline">
                {t("moveRetry")}
              </button>
            </div>
          ) : list === null ? (
            <p role="status" className="py-6 text-center text-sm text-muted-foreground">{t("loading")}</p>
          ) : list.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("moveNoTime")}</p>
          ) : (
            <div className="flex flex-wrap justify-center gap-2">
              {list.map((s) => (
                <button
                  key={`${s.start}-${s.end}`}
                  type="button"
                  onClick={() => onPick(s)}
                  className="flex min-w-[7.5rem] flex-col items-center justify-center rounded-xl border border-border bg-background bg-clip-padding px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-primary/10 hover:border-primary/40"
                >
                  <span className="tabular-nums">
                    {fromInstant(s.start, offset).time} – {fromInstant(s.end, offset).time}
                  </span>
                  {s.slotId && <span className="text-[11px] font-normal text-muted-foreground">{t("moveFreeSlot")}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
