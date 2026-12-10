import { useState, type ReactNode } from "react";
import { ChevronDown, Clock, Video, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

// "индивидуально · 1/1" / "группа · 2/10". With colour: no one booked is red, some places
// taken is orange, full is green.
export function LessonFillLabel({
  isGroup,
  booked,
  capacity,
  colored = true,
}: {
  isGroup: boolean;
  booked: number;
  capacity: number;
  colored?: boolean;
}) {
  const { t } = useLanguage();
  const cap = capacity >= 9999 ? "∞" : String(capacity);
  const tone = !colored
    ? "bg-muted text-muted-foreground"
    : booked === 0
      ? "bg-red-50 text-red-600 dark:bg-red-950/30 dark:text-red-400"
      : booked < capacity
        ? "bg-orange-50 text-orange-600 dark:bg-orange-950/30 dark:text-orange-400"
        : "bg-green-50 text-green-700 dark:bg-green-950/30 dark:text-green-400";
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium", tone)}>
      {isGroup ? t("lessonGroupLabel") : t("lessonIndividual")} · {booked}/{cap}
    </span>
  );
}

// "Анна Ковалёва" → "Анна К."
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return parts[0] || "—";
  return `${parts[0]} ${parts[1].charAt(0).toUpperCase()}.`;
}

const iconButton = "h-7 w-7 flex items-center justify-center rounded-md transition-colors";


export default function LessonCard({
  timeLabel,
  title,
  isGroup,
  capacity,
  students = [],
  bookedCount,
  hasLink,
  linkDisabled,
  action,
  onOpen,
  onLink,
  onMove,
  onDelete,
  deleteLabel,
}: {
  timeLabel: string;
  title?: string | null;
  isGroup: boolean;
  capacity: number;
  students?: { id: string; name: string }[];
  bookedCount?: number;
  hasLink?: boolean;
  linkDisabled?: boolean;
  action?: ReactNode;
  onOpen?: () => void;
  onLink?: () => void;
  onMove?: () => void;
  onDelete?: () => void;
  deleteLabel?: string;
}) {
  const { t } = useLanguage();
  const [namesOpen, setNamesOpen] = useState(false);
  const booked = bookedCount ?? students.length;

  return (
    <div className="rounded-xl border border-primary/30 bg-card overflow-hidden">
      <div
        className={cn("flex flex-wrap items-center gap-2 p-3", onOpen && "cursor-pointer transition-colors hover:bg-muted/30")}
        onClick={onOpen}
      >
        <div className="flex items-center gap-1.5 flex-1 basis-[6.5rem] min-w-[6.5rem] flex-wrap">
          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-sm font-semibold tabular-nums">{timeLabel}</span>
          <LessonFillLabel isGroup={isGroup} booked={booked} capacity={capacity} />
          {title && (
            <span className="text-sm text-muted-foreground min-w-0 truncate" title={title}>
              {title}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 ml-auto" onClick={(e) => e.stopPropagation()}>
          {!isGroup && students.length > 0 && (
            <span className="max-w-[7rem] truncate text-xs font-medium text-foreground mr-1" title={students[0].name}>
              {shortName(students[0].name)}
            </span>
          )}
          {isGroup && students.length > 0 && (
            <button
              type="button"
              onClick={() => setNamesOpen((v) => !v)}
              aria-expanded={namesOpen}
              className={cn(
                "h-7 pl-2 pr-1 mr-1 flex items-center gap-0.5 rounded-md border border-border text-xs font-medium transition-colors",
                namesOpen ? "bg-primary/10 text-primary border-primary/40" : "text-foreground hover:bg-primary/10 hover:text-primary hover:border-primary/40",
              )}
            >
              {t("studentNames")}
              <ChevronDown className={cn("w-4 h-4 transition-transform", namesOpen && "rotate-180")} />
            </button>
          )}
          {action}
          {onLink && (
            <button
              type="button"
              onClick={onLink}
              disabled={linkDisabled}
              title={t("lessonLinkAdd")}
              aria-label={t("lessonLinkAdd")}
              className={cn(iconButton, "disabled:pointer-events-none disabled:opacity-40", hasLink ? "text-primary hover:bg-primary/10" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
            >
              <Video className="w-4 h-4" />
            </button>
          )}
          {onMove && (
            <button
              type="button"
              onClick={onMove}
              title={t("rescheduleLesson")}
              aria-label={t("rescheduleLesson")}
              className={cn(iconButton, "text-muted-foreground hover:bg-muted hover:text-foreground")}
            >
              <Clock className="w-4 h-4" />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              title={deleteLabel ?? t("delete")}
              aria-label={deleteLabel ?? t("delete")}
              className={cn(iconButton, "text-destructive hover:bg-destructive/10")}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {isGroup && namesOpen && students.length > 0 && (
        <ul className="border-t border-border/60 px-3 py-2 space-y-1">
          {students.map((s) => (
            <li key={s.id} className="text-sm text-foreground">
              {s.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
