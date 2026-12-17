import { ArrowRightLeft } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { invokeApi } from "@/lib/sessionApi";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import { enUS, kk, ru } from "date-fns/locale";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { useTimezone } from "@/contexts/TimezoneContext";
import { cn } from "@/lib/utils";

export type LessonMovedRecord = {
  id: string;
  product_title: string;
  new_date: string;
  new_time: string;
  created_at: string;
  rescheduled_by?: string | null;
  user_name?: string | null;
};

// "Урок перенесён на 11 дек., Пт, 10:00" in the viewer's language and time zone.
export function useLessonMovedText() {
  const { t, language } = useLanguage();
  const { convertSlotToUser } = useTimezone();
  const locale = { en: enUS, kk, ru }[language] ?? ru;
  return (date: string, time: string) => {
    const local = convertSlotToUser(date, time);
    const d = parseISO(local.date);
    let day: string;
    if (language === "en") {
      day = format(d, "MMM d, EEE", { locale });
    } else {
      const weekday = format(d, "EEEEEE", { locale });
      day = `${format(d, "d MMM", { locale })}, ${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}`;
    }
    return t("lessonMovedTo").replace("{date}", day).replace("{time}", local.time);
  };
}

export default function LessonMovedNotice({ record, isNew }: { record: LessonMovedRecord; isNew: boolean }) {
  const { t, language } = useLanguage();
  const movedText = useLessonMovedText();
  const locale = { en: enUS, kk, ru }[language] ?? ru;

  return (
    <Card className="relative overflow-hidden">
      {isNew && (
        <div className="absolute top-0 right-0">
          <Badge className="rounded-none rounded-bl-lg bg-primary text-primary-foreground text-xs px-2 py-1">
            {t("new")}
          </Badge>
        </div>
      )}
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center flex-shrink-0">
            <ArrowRightLeft className="w-5 h-5 text-orange-600 dark:text-orange-400" />
          </div>
          <div className={cn("flex-1 min-w-0", isNew && "pr-12")}>
            <p className="text-base font-medium text-foreground">{movedText(record.new_date, record.new_time)}</p>
            <p className="text-sm text-muted-foreground mt-1">
              {record.user_name ? `${record.user_name} · ` : ""}
              {record.product_title}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              {formatDistanceToNow(new Date(record.created_at), { addSuffix: true, locale })}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// Lessons the seller's or teacher's students moved themselves, newest first.
export function StudentMovedLessons({
  creds,
  productIds,
  scheduleIds,
  lastViewedAt,
}: {
  creds: Record<string, string>;
  productIds: string[];
  scheduleIds?: string[];
  lastViewedAt?: Date | null;
}) {
  const { data: moved = [] } = useQuery({
    queryKey: ["student-moved-lessons-for-teacher", productIds, scheduleIds ?? null],
    enabled: productIds.length > 0 && (!scheduleIds || scheduleIds.length > 0),
    refetchInterval: 60_000,
    queryFn: async () => {
      const data = await invokeApi<{ reschedules: LessonMovedRecord[] }>("manage-bookings", {
        action: "list_reschedules",
        ...creds,
        productIds,
        scheduleIds,
      });
      return (data.reschedules ?? []).slice(0, 50);
    },
  });
  if (!moved.length) return null;
  const since = lastViewedAt ?? new Date(Date.now() - 24 * 60 * 60 * 1000);
  return (
    <div className="space-y-2">
      {moved.map((r) => (
        <LessonMovedNotice key={r.id} record={r} isNew={new Date(r.created_at) > since} />
      ))}
    </div>
  );
}
