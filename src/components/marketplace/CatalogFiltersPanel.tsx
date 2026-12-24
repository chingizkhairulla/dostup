import { useEffect, useRef, useState } from "react";
import { ArrowLeft, SlidersHorizontal } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { useLanguage } from "@/contexts/LanguageContext";
import { useIsMobile } from "@/hooks/use-mobile";
import type { CatalogSortMode } from "@/lib/catalog";
import { cn } from "@/lib/utils";

export type CatalogFiltersState = {
  sort: CatalogSortMode;
  minPrice: number | null;
  maxPrice: number | null;
};

type CatalogFiltersPanelProps = {
  sort: CatalogSortMode;
  onSortChange: (sort: CatalogSortMode) => void;
  minBound: number;
  maxBound: number;
  hasProducts: boolean;
  minPrice: number | null;
  maxPrice: number | null;
  onPriceChange: (minPrice: number | null, maxPrice: number | null) => void;
  hideLabelOnMobile?: boolean;
};

export function countActiveCatalogFilters(state: {
  minPrice: number | null;
  maxPrice: number | null;
  minBound: number;
  maxBound: number;
}): number {
  const hasMin = state.minPrice !== null && state.minPrice > state.minBound;
  const hasMax = state.maxPrice !== null && state.maxPrice < state.maxBound;
  return hasMin || hasMax ? 1 : 0;
}

const CatalogFiltersPanel = ({
  sort,
  onSortChange,
  minBound,
  maxBound,
  hasProducts,
  minPrice,
  maxPrice,
  onPriceChange,
  hideLabelOnMobile = false,
}: CatalogFiltersPanelProps) => {
  const { t } = useLanguage();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ top: number; right: number }>({ top: 0, right: 16 });
  const pushedHistoryRef = useRef(false);
  const closingViaPopRef = useRef(false);

  const safeMin = Math.max(0, Math.floor(minBound));
  const safeMax = Math.max(safeMin, Math.ceil(maxBound));
  const effectiveMin = minPrice !== null ? Math.min(Math.max(minPrice, safeMin), safeMax) : safeMin;
  const effectiveMax = maxPrice !== null ? Math.min(Math.max(maxPrice, effectiveMin), safeMax) : safeMax;

  const [fromInput, setFromInput] = useState<string>(String(effectiveMin));
  const [toInput, setToInput] = useState<string>(String(effectiveMax));

  useEffect(() => {
    setFromInput(String(effectiveMin));
    setToInput(String(effectiveMax));
  }, [effectiveMin, effectiveMax]);

  const activeCount = countActiveCatalogFilters({
    minPrice,
    maxPrice,
    minBound: safeMin,
    maxBound: safeMax,
  });

  useEffect(() => {
    if (!open || isMobile) return;
    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPopoverPos({
        top: rect.bottom + 8,
        right: Math.max(12, window.innerWidth - rect.right),
      });
    };
    updatePosition();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("keydown", handleKey);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("keydown", handleKey);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [open, isMobile]);

  useEffect(() => {
    if (!isMobile) return;
    if (!open) {
      if (pushedHistoryRef.current && !closingViaPopRef.current) {
        pushedHistoryRef.current = false;
        window.history.back();
      }
      closingViaPopRef.current = false;
      return;
    }
    if (!pushedHistoryRef.current) {
      window.history.pushState({ catalogFiltersModal: true }, "");
      pushedHistoryRef.current = true;
    }
    const handlePop = () => {
      if (!pushedHistoryRef.current) return;
      pushedHistoryRef.current = false;
      closingViaPopRef.current = true;
      setOpen(false);
    };
    window.addEventListener("popstate", handlePop);
    return () => window.removeEventListener("popstate", handlePop);
  }, [open, isMobile]);

  const applyRange = (nextMin: number, nextMax: number) => {
    const clampedMin = Math.min(Math.max(Math.round(nextMin), safeMin), safeMax);
    const clampedMax = Math.min(Math.max(Math.round(nextMax), clampedMin), safeMax);
    const isFullRange = clampedMin <= safeMin && clampedMax >= safeMax;
    onPriceChange(
      isFullRange ? null : clampedMin,
      isFullRange ? null : clampedMax,
    );
  };

  const handleSliderChange = (values: number[]) => {
    if (values.length === 1) {
      applyRange(safeMin, safeMin);
      return;
    }
    const [nextMin, nextMax] = values;
    if (nextMax <= safeMin) {
      applyRange(safeMin, safeMin);
      return;
    }
    applyRange(nextMin, nextMax);
  };

  const handleFromBlur = () => {
    const parsed = Number(fromInput.replace(/[^\d]/g, ""));
    if (Number.isNaN(parsed) || fromInput.trim() === "") {
      applyRange(safeMin, effectiveMax);
      return;
    }
    const clamped = Math.min(Math.max(parsed, safeMin), safeMax);
    applyRange(clamped, Math.max(clamped, effectiveMax));
  };

  const handleToBlur = () => {
    const parsed = Number(toInput.replace(/[^\d]/g, ""));
    if (Number.isNaN(parsed) || toInput.trim() === "") {
      applyRange(effectiveMin, safeMax);
      return;
    }
    const clamped = Math.min(Math.max(parsed, safeMin), safeMax);
    applyRange(Math.min(effectiveMin, clamped), clamped);
  };

  const sliderValue = [effectiveMin, effectiveMax];
  const hasRange = hasProducts && safeMax > safeMin;

  const panelBody = (
    <div className="space-y-5">
      <div className="space-y-2.5">
        <p className="text-sm font-medium text-[#6B7280]">{t("catalogSortPrefix")}</p>
        <div className="flex flex-col gap-1.5">
          {(
            [
              { value: "best", emoji: "🏆", labelKey: "catalogSortBest" },
              { value: "budget", emoji: "💸", labelKey: "catalogSortBudget" },
            ] as const
          ).map((option) => {
            const selected = sort === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={selected}
                onClick={() => onSortChange(option.value)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-xl px-3.5 py-2.5 text-left text-[15px] font-medium transition-colors focus-ring",
                  selected
                    ? "bg-[#FFF0E6] text-[#FF6B00]"
                    : "bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
                )}
              >
                <span aria-hidden>{option.emoji}</span>
                <span>{t(option.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {hasRange && (
        <>
          <div className="h-px bg-[#E3E5E8]" aria-hidden />
          <div className="space-y-3">
            <p className="text-sm font-medium text-[#6B7280]">{t("catalogPriceLabel")}</p>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex items-center gap-2 rounded-xl border border-[#E3E5E8] bg-white px-3 py-2">
                <span className="text-xs text-[#9AA0A6]">{t("catalogPriceFrom")}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label={t("catalogPriceFrom")}
                  value={fromInput}
                  onChange={(e) => setFromInput(e.target.value)}
                  onBlur={handleFromBlur}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleFromBlur();
                  }}
                  className="min-w-0 flex-1 bg-transparent text-sm font-medium text-[#1F2328] outline-none"
                />
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-[#E3E5E8] bg-white px-3 py-2">
                <span className="text-xs text-[#9AA0A6]">{t("catalogPriceTo")}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label={t("catalogPriceTo")}
                  value={toInput}
                  onChange={(e) => setToInput(e.target.value)}
                  onBlur={handleToBlur}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleToBlur();
                  }}
                  className="min-w-0 flex-1 bg-transparent text-sm font-medium text-[#1F2328] outline-none"
                />
              </label>
            </div>
            <div className="px-1 py-2">
              <Slider
                value={sliderValue}
                min={safeMin}
                max={safeMax}
                step={1}
                minStepsBetweenThumbs={0}
                onValueChange={handleSliderChange}
                aria-label={t("catalogPriceLabel")}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );

  const showLabel = !isMobile || !hideLabelOnMobile;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t("catalogFilters")}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "relative inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border text-sm font-medium transition-colors focus-ring",
          showLabel ? "px-4" : "w-10 px-0",
          activeCount > 0
            ? "border-[#FF6B00]/30 bg-[#FFF0E6] text-[#FF6B00]"
            : "border-[#E3E5E8] bg-white text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#1F2328]",
        )}
      >
        <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden />
        {showLabel && <span>{t("catalogFilters")}</span>}
        {activeCount > 0 && !isMobile && (
          <span
            data-testid="filters-count-badge"
            className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#FF6B00] px-1 text-[11px] font-semibold text-white"
          >
            {activeCount}
          </span>
        )}
        {activeCount > 0 && isMobile && (
          <span
            data-testid="filters-count-badge"
            className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#FF6B00] px-1 text-[11px] font-semibold text-white"
          >
            {activeCount}
          </span>
        )}
      </button>

      {isMobile ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            hideCloseButton
            overlayClassName="bg-black/50"
            className="fixed inset-0 left-0 top-0 h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 gap-0 rounded-none border-0 bg-white p-0 shadow-none sm:rounded-none"
          >
            <DialogTitle className="sr-only">{t("catalogFilters")}</DialogTitle>
            <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
              <div className="flex h-14 shrink-0 items-center gap-2 border-b border-[#E3E5E8] px-3">
                <button
                  type="button"
                  aria-label={t("back")}
                  onClick={() => setOpen(false)}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#1F2328] transition-colors hover:bg-[#F3F4F6] focus-ring"
                >
                  <ArrowLeft className="h-5 w-5" aria-hidden />
                </button>
                <h2 className="truncate text-lg font-semibold text-[#1F2328]">{t("catalogFilters")}</h2>
              </div>
              <div className="flex-1 overflow-y-auto px-5 py-5">{panelBody}</div>
            </div>
          </DialogContent>
        </Dialog>
      ) : (
        open && (
          <>
            <div
              className="fixed inset-0 z-40 bg-black/50"
              aria-hidden
              onClick={() => setOpen(false)}
            />
            <div
              ref={popoverRef}
              role="dialog"
              aria-label={t("catalogFilters")}
              style={{ top: popoverPos.top, right: popoverPos.right }}
              className="fixed z-50 w-[300px] rounded-2xl border border-[#E3E5E8] bg-white p-4 shadow-xl"
            >
              {panelBody}
            </div>
          </>
        )
      )}
    </>
  );
};

export default CatalogFiltersPanel;
