import { useState } from "react";
import { ChevronDown, Clock, Link as LinkIcon, X } from "lucide-react";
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

// A lesson in the teacher's day list: time, fill label, who booked, and link / move / remove.
export default function LessonCard({
  timeLabel,
  title,
  isGroup,
  capacity,
  students,
  hasLink,
  onOpen,
  onLink,
  onMove,
  onDelete,
}: {
  timeLabel: string;
  title?: string | null;
  isGroup: boolean;
  capacity: number;
  students: { id: string; name: string }[];
  hasLink: boolean;
  onOpen: () => void;
  onLink: () => void;
  onMove: () => void;
  onDelete: () => void;
}) {
  const { t } = useLanguage();
  const [namesOpen, setNamesOpen] = useState(false);
  const booked = students.length;

  return (
    <div className="rounded-xl border border-primary/30 bg-card overflow-hidden">
      <div
        className="p-3 cursor-pointer hover:bg-muted/30 transition-colors flex flex-wrap items-center gap-2"
        onClick={onOpen}
      >
        <div className="flex items-center gap-1.5 flex-1 basis-[6.5rem] min-w-[6.5rem] flex-wrap">
          <span className="text-sm font-semibold tabular-nums shrink-0">{timeLabel}</span>
          <LessonFillLabel isGroup={isGroup} booked={booked} capacity={capacity} />
          {title && (
            <span className="text-sm text-muted-foreground min-w-0 truncate" title={title}>
              {title}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 ml-auto" onClick={(e) => e.stopPropagation()}>
          {!isGroup && booked > 0 && (
            <span className="max-w-[7rem] truncate text-xs font-medium text-foreground mr-1" title={students[0].name}>
              {shortName(students[0].name)}
            </span>
          )}
          {isGroup && booked > 0 && (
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
          <button
            type="button"
            onClick={onLink}
            title={t("lessonLinkAdd")}
            aria-label={t("lessonLinkAdd")}
            className={cn(iconButton, hasLink ? "text-primary hover:bg-primary/10" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
          >
            <LinkIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onMove}
            title={t("rescheduleLesson")}
            aria-label={t("rescheduleLesson")}
            className={cn(iconButton, "text-muted-foreground hover:bg-muted hover:text-foreground")}
          >
            <Clock className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title={t("delete")}
            aria-label={t("delete")}
            className={cn(iconButton, "text-destructive hover:bg-destructive/10")}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {isGroup && namesOpen && booked > 0 && (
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
