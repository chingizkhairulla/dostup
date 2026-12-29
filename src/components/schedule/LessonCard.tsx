import { useState, type ReactNode } from "react";
import { ChevronDown, Clock, Video, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { lessonTone } from "./lessonTone";

// "индивидуально · 1/1" / "группа · 2/10". Mockup «Перенос уроков», step 6: nobody booked is
// light red, some places taken light orange, full light green. Only the label is coloured.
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
  const fill = lessonTone(booked, capacity);
  const tone = !colored
    ? "border-border bg-muted text-muted-foreground"
    : fill === "free"
      ? "border-red-200 bg-red-50 text-red-600 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400"
      : fill === "partial"
        ? "border-orange-200 bg-orange-50 text-orange-600 dark:border-orange-900/50 dark:bg-orange-950/30 dark:text-orange-400"
        : "border-green-200 bg-green-50 text-green-700 dark:border-green-900/50 dark:bg-green-950/30 dark:text-green-400";
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded-full border bg-clip-padding px-2 py-0.5 text-[11px] font-semibold", tone)}>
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
  linkHref,
  action,
  onOpen,
  onLink,
  onMove,
  onDelete,
  deleteLabel,
  past = false,
  unavailable = false,
  saving = false,
  openLabel,
  confirmDelete = false,
}: {
  timeLabel: string;
  title?: string | null;
  isGroup: boolean;
  capacity: number;
  students?: { id: string; name: string }[];
  bookedCount?: number;
  hasLink?: boolean;
  /** Opens the lesson link directly (buyer side). */
  linkHref?: string;
  action?: ReactNode;
  onOpen?: () => void;
  onLink?: () => void;
  onMove?: () => void;
  onDelete?: () => void;
  deleteLabel?: string;
  past?: boolean;
  unavailable?: boolean;
  /** Just created and not saved yet: shown, but not clickable. */
  saving?: boolean;
  openLabel?: string;
  /** The cross asks «Точно отменить занятие?» with one «Да» first; a click outside closes it. */
  confirmDelete?: boolean;
}) {
  const { t } = useLanguage();
  const [namesOpen, setNamesOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const booked = bookedCount ?? students.length;
  const showActions = !past && !unavailable;

  return (
    <div className={cn("rounded-xl border overflow-hidden", saving && "pointer-events-none", past || unavailable ? "border-border bg-muted/70" : "border-primary/30 bg-card")}>
      <div
        className={cn("relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 p-3", onOpen && "transition-colors hover:bg-muted/30 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ring")}
      >
        {onOpen && (
          <button type="button" className="absolute inset-0 cursor-pointer rounded-xl" onClick={onOpen}
            aria-label={`${openLabel ?? t("scheduleLessonDetails")} · ${timeLabel}${title ? ` · ${title}` : ""}`} />
        )}
        {/* Phone: with a title below, the whole first row; without one, the buttons share the row
            and sit level with the fill label and the names. */}
        <div className={cn("relative pointer-events-none sm:col-span-1 flex min-w-0 flex-wrap items-center gap-1.5", title && "col-span-2")}>
          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-sm font-semibold tabular-nums">{timeLabel}</span>
          {/* Time and fill label first; who booked wraps to the next line when the row is full. */}
          <>
            <LessonFillLabel isGroup={isGroup} booked={booked} capacity={capacity} />
            {!isGroup && students.length > 0 && (
              <span className="min-w-0 max-w-[7rem] truncate rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground" title={students[0].name}>
                {shortName(students[0].name)}
              </span>
            )}
            {isGroup && students.length > 0 && (
              <Popover open={namesOpen} onOpenChange={setNamesOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      "pointer-events-auto h-7 shrink-0 whitespace-nowrap pl-2 pr-1 flex items-center gap-0.5 rounded-md border text-xs font-medium transition-colors",
                      namesOpen
                        ? "bg-primary/10 text-primary border-primary/40"
                        : "border-border text-foreground hover:bg-primary/10 hover:text-primary hover:border-primary/40",
                    )}
                  >
                    {t("studentNames")}
                    <ChevronDown className={cn("w-4 h-4 transition-transform", namesOpen && "rotate-180")} />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-auto min-w-[9rem] max-w-[16rem] rounded-xl p-2">
                  <ul className="app-scroll max-h-60 space-y-0.5 overflow-y-auto">
                    {students.map((s) => (
                      <li key={s.id} className="truncate rounded-md px-2 py-1 text-sm text-foreground" title={s.name}>
                        {s.name}
                      </li>
                    ))}
                  </ul>
                </PopoverContent>
              </Popover>
            )}
          </>
        </div>

        {/* Own line under the time, whatever the title's length. */}
        {title && (
          <span className="relative pointer-events-none col-start-1 row-start-2 min-w-0 truncate text-sm text-muted-foreground" title={title}>
            {title}
          </span>
        )}

        <div className={cn("relative pointer-events-none [&>button]:pointer-events-auto [&>a]:pointer-events-auto col-start-2 flex items-center justify-end gap-1", title ? "row-start-2 sm:row-start-1 sm:row-span-2" : "self-end sm:self-center")}>
          {past && <span className="text-xs text-muted-foreground">{t("schedulePast")}</span>}
          {showActions && action}
          {/* A real link, not window.open: popup and ad blockers let it through. */}
          {showActions && linkHref && (
            <a
              href={linkHref}
              target="_blank"
              rel="noopener noreferrer"
              title={t("lessonLinkAdd")}
              aria-label={t("lessonLinkAdd")}
              className={cn(iconButton, "text-primary hover:bg-primary/10")}
            >
              <Video className="w-4 h-4" />
            </a>
          )}
          {showActions && !linkHref && onLink && (
            <button
              type="button"
              onClick={onLink}
              title={t("lessonLinkAdd")}
              aria-label={t("lessonLinkAdd")}
              className={cn(iconButton, hasLink ? "text-primary hover:bg-primary/10" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
            >
              <Video className="w-4 h-4" />
            </button>
          )}
          {showActions && onMove && (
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
          {showActions && onDelete && !confirmDelete && (
            <button
              type="button"
              onClick={onDelete}
              title={deleteLabel ?? t("delete")}
              aria-label={deleteLabel ?? t("delete")}
              className={cn(iconButton, "text-foreground/70 hover:bg-muted hover:text-foreground")}
            >
              <X className="w-4 h-4" />
            </button>
          )}
          {showActions && onDelete && confirmDelete && (
            <Popover open={confirmOpen} onOpenChange={setConfirmOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  title={deleteLabel ?? t("delete")}
                  aria-label={deleteLabel ?? t("delete")}
                  className={cn(iconButton, confirmOpen ? "bg-muted text-foreground" : "text-foreground/70 hover:bg-muted hover:text-foreground")}
                >
                  <X className="w-4 h-4" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="flex w-auto items-center gap-3 rounded-xl p-3">
                <span className="text-sm font-medium text-foreground">{t("lessonCancelConfirm")}</span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmOpen(false);
                    onDelete();
                  }}
                  className="h-8 shrink-0 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-transform hover:scale-105"
                >
                  {t("yes")}
                </button>
              </PopoverContent>
            </Popover>
          )}
        </div>
      </div>

    </div>
  );
}
