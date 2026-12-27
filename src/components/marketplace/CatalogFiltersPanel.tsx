import { useEffect, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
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
  const [popoverPos, setPopoverPos] = useState<{
    top?: number;
    bottom?: number;
    right: number;
    maxHeight: number;
    placement: "bottom" | "top";
  }>({ top: 0, right: 16, maxHeight: 400, placement: "bottom" });
  const [desktopMounted, setDesktopMounted] = useState(false);
  const [desktopVisible, setDesktopVisible] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const openRafRef = useRef<number | null>(null);
  const pushedHistoryRef = useRef(false);
  const closingViaPopRef = useRef(false);

  const safeMin = Math.max(0, Math.floor(minBound));
  const safeMax = Math.max(safeMin, Math.ceil(maxBound));
  const effectiveMin = minPrice !== null ? Math.min(Math.max(minPrice, safeMin), safeMax) : safeMin;
  const effectiveMax = maxPrice !== null ? Math.min(Math.max(maxPrice, effectiveMin), safeMax) : safeMax;

  const [fromInput, setFromInput] = useState<string>(String(effectiveMin));
  const [toInput, setToInput] = useState<string>(String(effectiveMax));
  const fromInputRef = useRef(fromInput);
  const toInputRef = useRef(toInput);
  fromInputRef.current = fromInput;
  toInputRef.current = toInput;

  useEffect(() => {
    setFromInput(String(effectiveMin));
    setToInput(String(effectiveMax));
  }, [effectiveMin, effectiveMax]);

  const applyRange = (nextMin: number, nextMax: number) => {
    const clampedMin = Math.min(Math.max(Math.round(nextMin), safeMin), safeMax);
    const clampedMax = Math.min(Math.max(Math.round(nextMax), clampedMin), safeMax);
    const isFullRange = clampedMin <= safeMin && clampedMax >= safeMax;
    onPriceChange(
      isFullRange ? null : clampedMin,
      isFullRange ? null : clampedMax,
    );
  };

  const commitPendingPrices = () => {
    const rawFrom = fromInputRef.current.trim();
    const rawTo = toInputRef.current.trim();
    const fromChanged = rawFrom !== String(effectiveMin);
    const toChanged = rawTo !== String(effectiveMax);
    if (!fromChanged && !toChanged) return;
    const parsedFrom = Number(rawFrom.replace(/[^\d]/g, ""));
    const parsedTo = Number(rawTo.replace(/[^\d]/g, ""));
    const nextFrom =
      !fromChanged
        ? effectiveMin
        : Number.isNaN(parsedFrom) || rawFrom === ""
          ? safeMin
          : Math.min(Math.max(parsedFrom, safeMin), safeMax);
    const nextTo =
      !toChanged
        ? effectiveMax
        : Number.isNaN(parsedTo) || rawTo === ""
          ? safeMax
          : Math.min(Math.max(parsedTo, safeMin), safeMax);
    if (toChanged && !fromChanged) {
      applyRange(Math.min(nextFrom, nextTo), nextTo);
      return;
    }
    if (fromChanged && !toChanged) {
      applyRange(nextFrom, Math.max(nextFrom, nextTo));
      return;
    }
    applyRange(Math.min(nextFrom, nextTo), Math.max(nextFrom, nextTo));
  };

  const commitPendingPricesRef = useRef(commitPendingPrices);
  commitPendingPricesRef.current = commitPendingPrices;

  const closePanel = () => {
    commitPendingPricesRef.current();
    setOpen(false);
  };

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
      const margin = 12;
      const gap = 8;
      const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - gap - margin);
      const spaceAbove = Math.max(0, rect.top - gap - margin);
      const panelHeight = popoverRef.current?.offsetHeight || 310;
      const placeAbove = spaceBelow < panelHeight && spaceAbove > spaceBelow;
      setPopoverPos(
        placeAbove
          ? {
              bottom: Math.max(margin, window.innerHeight - rect.top + gap),
              right: Math.max(margin, window.innerWidth - rect.right),
              maxHeight: Math.max(160, spaceAbove),
              placement: "top",
            }
          : {
              top: Math.max(margin, rect.bottom + gap),
              right: Math.max(margin, window.innerWidth - rect.right),
              maxHeight: Math.max(160, spaceBelow),
              placement: "bottom",
            },
      );
    };
    updatePosition();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        commitPendingPricesRef.current();
        setOpen(false);
      }
    };
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      commitPendingPricesRef.current();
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
  }, [open, isMobile, desktopMounted]);

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (openRafRef.current !== null) {
      window.cancelAnimationFrame(openRafRef.current);
      openRafRef.current = null;
    }
    if (isMobile) {
      setDesktopMounted(false);
      setDesktopVisible(false);
      return;
    }
    if (open) {
      setDesktopMounted(true);
      openRafRef.current = window.requestAnimationFrame(() => {
        openRafRef.current = null;
        setDesktopVisible(true);
      });
      return () => {
        if (openRafRef.current !== null) {
          window.cancelAnimationFrame(openRafRef.current);
          openRafRef.current = null;
        }
      };
    }
    setDesktopVisible(false);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setDesktopMounted(false);
    }, 180);
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };
  }, [open, isMobile]);

  useEffect(() => {
    if (!isMobile || !open) {
      if (pushedHistoryRef.current && !closingViaPopRef.current) {
        pushedHistoryRef.current = false;
        window.history.back();
      }
      closingViaPopRef.current = false;
      return;
    }
    if (!pushedHistoryRef.current) {
      window.history.pushState({ ...(window.history.state ?? {}), catalogFiltersModal: true }, "");
      pushedHistoryRef.current = true;
    }
    const handlePop = () => {
      if (!pushedHistoryRef.current) return;
      pushedHistoryRef.current = false;
      closingViaPopRef.current = true;
      commitPendingPricesRef.current();
      setOpen(false);
    };
    window.addEventListener("popstate", handlePop);
    return () => window.removeEventListener("popstate", handlePop);
  }, [open, isMobile]);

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
                  "flex w-full items-center gap-2 rounded-xl px-3.5 py-2.5 text-left text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FF6B00]",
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
              <label className="flex items-center gap-2 rounded-xl border border-[#E3E5E8] bg-white px-3 py-2 focus-within:border-[#FF6B00] focus-within:ring-1 focus-within:ring-[#FF6B00]">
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
              <label className="flex items-center gap-2 rounded-xl border border-[#E3E5E8] bg-white px-3 py-2 focus-within:border-[#FF6B00] focus-within:ring-1 focus-within:ring-[#FF6B00]">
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
            <div data-vaul-no-drag className="px-1 py-2">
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
        onClick={() => {
          if (open) closePanel();
          else setOpen(true);
        }}
        className={cn(
          "relative inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] focus-visible:ring-offset-0",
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
        <Drawer
          open={open}
          onOpenChange={(next) => {
            if (!next) closePanel();
            else setOpen(true);
          }}
        >
          <DrawerContent
            className="rounded-t-2xl border-[#E3E5E8] bg-white pb-[env(safe-area-inset-bottom)] [&>div:first-child]:mt-2.5 [&>div:first-child]:h-1 [&>div:first-child]:w-10 [&>div:first-child]:bg-[#D1D5DB]"
            overlayClassName="bg-black/50"
          >
            <DrawerTitle className="sr-only">{t("catalogFilters")}</DrawerTitle>
            <div className="flex max-h-[80vh] flex-col">
              <div className="px-5 pt-4 pb-2">
                <h2 className="text-center text-lg font-semibold text-[#1F2328]">{t("catalogFilters")}</h2>
              </div>
              <div className="flex-1 overflow-y-auto px-5 pt-2 pb-6">{panelBody}</div>
            </div>
          </DrawerContent>
        </Drawer>
      ) : (
        (open || desktopMounted) && (
          <>
            <div
              className={cn(
                "fixed inset-0 z-40 bg-black/50 transition-opacity duration-200 ease-out motion-reduce:transition-none",
                desktopVisible ? "opacity-100" : "pointer-events-none opacity-0",
              )}
              aria-hidden
              onClick={closePanel}
            />
            <div
              ref={popoverRef}
              role="dialog"
              aria-label={t("catalogFilters")}
              style={{
                top: popoverPos.top,
                bottom: popoverPos.bottom,
                right: popoverPos.right,
                maxHeight: popoverPos.maxHeight,
              }}
              className={cn(
                "fixed z-50 w-[300px] overflow-y-auto rounded-2xl border border-[#E3E5E8] bg-white p-4 shadow-xl transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none",
                popoverPos.placement === "top" ? "origin-bottom-right" : "origin-top-right",
                desktopVisible
                  ? "translate-y-0 scale-100 opacity-100"
                  : popoverPos.placement === "top"
                    ? "pointer-events-none translate-y-1 scale-95 opacity-0"
                    : "pointer-events-none -translate-y-1 scale-95 opacity-0",
              )}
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
