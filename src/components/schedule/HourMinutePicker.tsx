import { useEffect, useRef, useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

const LABELS = {
  ru: { hours: "Часы", minutes: "Минуты" },
  kk: { hours: "Сағат", minutes: "Минут" },
  en: { hours: "Hours", minutes: "Minutes" },
} as const;

const columnClass =
  "overflow-y-auto overscroll-contain touch-pan-y space-y-1 text-center pr-3 max-h-48 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:bg-muted-foreground/30 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-track]:bg-transparent";

// Hours and minutes (5-minute step) in two columns, the same look as the slot wizard's picker.
export default function HourMinutePicker({
  value,
  onChange,
  children,
  isDisabled,
}: {
  value: string;
  onChange: (time: string) => void;
  children: ReactNode;
  isDisabled?: (time: string) => boolean;
}) {
  const { language } = useLanguage();
  const labels = LABELS[language] ?? LABELS.ru;
  const [open, setOpen] = useState(false);
  const hoursRef = useRef<HTMLDivElement>(null);
  const minutesRef = useRef<HTMLDivElement>(null);
  const [h, m] = value.split(":");
  // Minutes that do not fall on the 5-minute grid still highlight the closest one.
  const mGrid = String(Math.floor(Number(m) / 5) * 5).padStart(2, "0");

  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      for (const ref of [hoursRef, minutesRef]) {
        const el = ref.current?.querySelector<HTMLElement>('[data-selected="true"]');
        if (el && ref.current) ref.current.scrollTop = el.offsetTop - ref.current.clientHeight / 2 + el.clientHeight / 2;
      }
    });
    return () => cancelAnimationFrame(id);
  }, [open]);

  const cell = (selected: boolean, disabled: boolean) =>
    cn(
      "w-full h-8 flex items-center justify-center text-sm font-mono rounded-lg transition-colors",
      selected ? "bg-primary text-primary-foreground font-bold" : "text-foreground hover:bg-muted",
      disabled && "opacity-30 pointer-events-none",
    );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="center"
        sideOffset={6}
        className="w-52 p-2.5 bg-card border border-border rounded-xl shadow-xl select-none"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="grid grid-cols-2 gap-3 pb-1.5 mb-1.5 border-b border-border/50 text-[11px] font-semibold text-muted-foreground px-1">
          <span>{labels.hours}</span>
          <span>{labels.minutes}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 h-48 py-0.5">
          <div ref={hoursRef} onWheel={(e) => e.stopPropagation()} className={columnClass}>
            {HOURS.map((hour) => {
              const next = `${hour}:${mGrid}`;
              const disabled = !!isDisabled?.(`${hour}:55`);
              return (
                <button
                  key={hour}
                  type="button"
                  data-selected={hour === h ? "true" : "false"}
                  className={cell(hour === h, disabled)}
                  onClick={() => {
                    const firstOk = MINUTES.find((min) => !isDisabled?.(`${hour}:${min}`));
                    onChange(isDisabled?.(next) && firstOk ? `${hour}:${firstOk}` : next);
                  }}
                >
                  {hour}
                </button>
              );
            })}
          </div>
          <div ref={minutesRef} onWheel={(e) => e.stopPropagation()} className={columnClass}>
            {MINUTES.map((min) => {
              const next = `${h}:${min}`;
              return (
                <button
                  key={min}
                  type="button"
                  data-selected={min === mGrid ? "true" : "false"}
                  className={cell(min === mGrid, !!isDisabled?.(next))}
                  onClick={() => {
                    onChange(next);
                    setOpen(false);
                  }}
                >
                  {min}
                </button>
              );
            })}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
