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
  onMoved: () => void;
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
  const context = useMoveContext(changed ? target : null, creds, candidateDay);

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
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["move-context"] });
      onMoved();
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

  const rangeTone = {
    free: "bg-green-500/10 text-green-700 dark:text-green-400",
    busy: "bg-red-500/10 text-red-700 dark:text-red-400",
  };
  const timeButton = cn(
    "rounded-lg border bg-background px-2 py-1 text-foreground transition-colors hover:bg-muted sm:px-3",
    status === "free" ? "border-green-600/60" : status === "busy" ? "border-red-500/70" : "border-border",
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

  const pillBase = "h-8 px-3 rounded-lg text-sm font-medium transition-colors";
  const idle = "bg-card text-muted-foreground hover:bg-muted hover:text-foreground";

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent
          hideCloseButton
          aria-describedby={undefined}
          overlayClassName="bg-black/60"
          className="w-[calc(100%-2rem)] max-w-sm rounded-2xl p-5 gap-5"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <div className="flex items-center justify-between gap-3">
            <DialogTitle className="text-lg font-semibold">{t("rescheduleLesson")}</DialogTitle>
            <div className="flex rounded-lg border border-border p-0.5 text-xs">
              {[false, true].map((isBack) => (
                <button
                  key={String(isBack)}
                  type="button"
                  onClick={() => setBack(isBack)}
                  className={cn(
                    "h-6 px-2 rounded-md font-medium transition-colors",
                    back === isBack ? "bg-primary/10 text-primary" : idle,
                  )}
                >
                  {isBack ? t("moveBack") : t("moveForward")}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            {DELTAS.map((d) => {
              const disabled = back && base.start - d <= nowMinutes();
              return (
                <button
                  key={d}
                  type="button"
                  disabled={disabled}
                  onClick={() => setDelta(delta === d ? null : d)}
                  className={cn(
                    pillBase,
                    "flex-1 border border-border",
                    delta === d ? "bg-muted text-foreground" : idle,
                    disabled && "opacity-40 pointer-events-none",
                  )}
                >
                  {deltaLabel(d)}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col items-center gap-1">
            {dayLine && <span className="text-xs text-muted-foreground">{dayLine}</span>}
            <div className={cn(
              "flex items-center gap-2 rounded-xl p-1 text-2xl font-semibold tabular-nums",
              status === "free" || status === "busy" ? rangeTone[status] : "bg-muted/50",
            )}>
              <HourMinutePicker
                value={startLocal.time}
                onChange={setStart}
                isDisabled={(time) => dayStartOf(candidate.start, offset) + timeToMinutes(time) <= nowMinutes()}
              >
                <button type="button" className={timeButton}>
                  {startLocal.time}
                </button>
              </HourMinutePicker>
              <span>–</span>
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
              className="h-9 px-3 rounded-lg border border-border bg-card text-sm font-medium text-foreground transition-colors hover:bg-primary/10 hover:text-primary hover:border-primary/40"
            >
              {t("moveOtherTime")}
            </button>
            {status === "busy" ? (
              <button type="button" disabled className="h-9 px-4 rounded-lg bg-muted text-sm font-semibold text-muted-foreground">
                {t("moveBusy")}
              </button>
            ) : status === "free" ? (
              <button
                type="button"
                disabled={move.isPending}
                onClick={() => move.mutate(candidate)}
                className="h-9 px-4 rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition-transform hover:scale-105 disabled:opacity-60"
              >
                {t("moveDone")}
              </button>
            ) : status === "pending" ? (
              <span role="status" className="text-xs text-muted-foreground">{t("loading")}</span>
            ) : status === "error" ? (
              <button
                type="button"
                onClick={() => void context.refetch()}
                title={t("moveTimeLoadFailed")}
                className="text-right text-xs text-muted-foreground underline"
              >
                {t("moveRetry")}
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

  const workRange = (() => {
    if (!context.data) return null;
    const anchor = fromInstant(day + 720, PLATFORM_OFFSET_MIN).date;
    const s = fromInstant(slotInterval(anchor, context.data.workStart, context.data.workStart).start, offset).time;
    const e = fromInstant(slotInterval(anchor, context.data.workEnd, context.data.workEnd).start, offset).time;
    return `${s}–${e}`;
  })();

  const isTeacher = context.data?.role === "teacher";

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        hideCloseButton
        aria-describedby={undefined}
        overlayClassName="bg-transparent backdrop-blur-[2px]"
        className="w-[calc(100%-2rem)] max-w-md rounded-2xl p-5 gap-4"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">{t("moveOtherTime")}</DialogTitle>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            aria-label={t("movePrevDay")}
            disabled={day <= today}
            onClick={() => setDay(day - 1440)}
            className="h-8 w-8 flex items-center justify-center rounded-lg text-foreground hover:bg-muted transition-colors disabled:text-muted-foreground/40 disabled:hover:bg-transparent"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="min-w-[8rem] text-center text-base font-semibold">{title}</span>
          <button
            type="button"
            aria-label={t("moveNextDay")}
            onClick={() => setDay(day + 1440)}
            className="h-8 w-8 flex items-center justify-center rounded-lg text-foreground hover:bg-muted transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {isTeacher && workRange && (
          <p className="-mt-2 text-center text-xs text-muted-foreground">
            {t("moveWorkingTime").replace("{range}", workRange)}
          </p>
        )}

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
                  className="flex flex-col items-center rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <span className="tabular-nums">
                    {fromInstant(s.start, offset).time} – {fromInstant(s.end, offset).time}
                  </span>
                  {s.slotId && <span className="text-[10px] font-normal text-muted-foreground">{t("moveFreeSlot")}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
