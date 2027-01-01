import { ArrowRightLeft, Bell, XCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTimezone } from "@/contexts/TimezoneContext";
import { cn } from "@/lib/utils";
import {
  formatNotifDate,
  formatNotifTime,
  formatRelativeTime,
  type UnifiedNotification,
} from "@/lib/notifications";

interface NotificationCardProps {
  item: UnifiedNotification;
  isNew: boolean;
  onSelect: (item: UnifiedNotification) => void;
}

const LABELS = {
  ru: { date: "Дата:", time: "Время:", reason: "Причина:" },
  kk: { date: "Күні:", time: "Уақыты:", reason: "Себебі:" },
  en: { date: "Date:", time: "Time:", reason: "Reason:" },
};

export default function NotificationCard({ item, isNew, onSelect }: NotificationCardProps) {
  const { language } = useLanguage();
  const { convertSlotToUser } = useTimezone();
  const labels = LABELS[language] ?? LABELS.ru;

  const isReschedule = item.kind === "booking_rescheduled" || Boolean(item.oldDate || item.newDate);
  const hasBookingDate = Boolean(item.date || item.time || item.oldDate || item.newDate);

  const oldDateFormatted = formatNotifDate(item.oldDate, language, convertSlotToUser, item.oldTime);
  const newDateFormatted = formatNotifDate(item.newDate, language, convertSlotToUser, item.newTime);
  const oldTimeFormatted = formatNotifTime(item.oldDate, item.oldTime, convertSlotToUser);
  const newTimeFormatted = formatNotifTime(item.newDate, item.newTime, convertSlotToUser);

  const singleDateFormatted = formatNotifDate(item.date, language, convertSlotToUser, item.time);
  const singleTimeFormatted = formatNotifTime(item.date, item.time, convertSlotToUser);

  const dateValue = isReschedule
    ? oldDateFormatted && newDateFormatted
      ? oldDateFormatted === newDateFormatted
        ? newDateFormatted
        : `${oldDateFormatted} → ${newDateFormatted}`
      : newDateFormatted || oldDateFormatted
    : singleDateFormatted;

  const timeValue = isReschedule
    ? oldTimeFormatted && newTimeFormatted
      ? oldTimeFormatted === newTimeFormatted
        ? newTimeFormatted
        : `${oldTimeFormatted} → ${newTimeFormatted}`
      : newTimeFormatted || oldTimeFormatted
    : singleTimeFormatted;

  const IconComponent =
    item.icon === "cancel" ? XCircle : item.icon === "reschedule" ? ArrowRightLeft : Bell;

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className={cn(
        "w-full rounded-2xl border border-border bg-card p-4 text-left transition-colors",
        "hover:bg-muted/40 active:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
            item.tone === "red"
              ? "bg-destructive/10 text-destructive"
              : "bg-primary/10 text-primary",
          )}
        >
          <IconComponent className="h-5 w-5" strokeWidth={1.75} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 break-words text-[15px] font-semibold leading-snug text-foreground">
              {item.title}
            </p>
            <span
              className={cn(
                "shrink-0 whitespace-nowrap text-xs",
                isNew
                  ? "rounded-full bg-primary px-2.5 py-0.5 font-medium text-primary-foreground"
                  : "pt-0.5 text-muted-foreground",
              )}
            >
              {formatRelativeTime(item.createdAt, language)}
            </span>
          </div>

          {item.subtitle && (
            <p className="mt-0.5 break-words text-sm text-muted-foreground">
              {item.subtitle}
            </p>
          )}

          {item.extraText && (
            <p className="mt-1 break-words text-sm text-muted-foreground">
              {item.extraText}
            </p>
          )}

          {hasBookingDate && (dateValue || timeValue) && (
            <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-sm">
              {dateValue && (
                <span className="whitespace-nowrap">
                  <span className="font-semibold text-foreground">{labels.date}</span>{" "}
                  <span className="text-muted-foreground">{dateValue}</span>
                </span>
              )}
              {timeValue && (
                <span className="whitespace-nowrap">
                  <span className="font-semibold text-foreground">{labels.time}</span>{" "}
                  <span className="text-muted-foreground">{timeValue}</span>
                </span>
              )}
            </div>
          )}

          {item.reason && (
            <p className="mt-1 break-words text-sm">
              <span className="font-semibold text-foreground">{labels.reason}</span>{" "}
              <span className="text-muted-foreground">{item.reason}</span>
            </p>
          )}
        </div>
      </div>
    </button>
  );
}
