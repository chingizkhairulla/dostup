import { useEffect, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import TopicGroups, { TopicSearchField } from "@/components/marketplace/TopicGroups";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { useIsMobile } from "@/hooks/use-mobile";
import type { CatalogTopicItem } from "@/lib/catalog";
import { cn } from "@/lib/utils";

type TopicModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categorySlug: string;
  topics: CatalogTopicItem[];
  selectedTopic: string;
  onSelect: (topicName: string) => void;
};

const TopicModal = ({
  open,
  onOpenChange,
  categorySlug,
  topics,
  selectedTopic,
  onSelect,
}: TopicModalProps) => {
  const { t } = useLanguage();
  const isMobile = useIsMobile();
  const [query, setQuery] = useState("");
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [viewportStyle, setViewportStyle] = useState<{ bottom: number; height: number } | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const pushedHistoryRef = useRef(false);
  const closingViaPopRef = useRef(false);
  const closingViaSelectRef = useRef(false);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  useEffect(() => {
    if (!isMobile || !open) {
      if (pushedHistoryRef.current && !closingViaPopRef.current && !closingViaSelectRef.current) {
        pushedHistoryRef.current = false;
        window.history.back();
      } else {
        pushedHistoryRef.current = false;
      }
      closingViaPopRef.current = false;
      closingViaSelectRef.current = false;
      return;
    }
    if (!pushedHistoryRef.current) {
      window.history.pushState({ ...(window.history.state ?? {}), catalogTopicModal: true }, "");
      pushedHistoryRef.current = true;
    }
    const handlePop = () => {
      if (!pushedHistoryRef.current) return;
      pushedHistoryRef.current = false;
      closingViaPopRef.current = true;
      onOpenChangeRef.current(false);
    };
    window.addEventListener("popstate", handlePop);
    return () => window.removeEventListener("popstate", handlePop);
  }, [open, isMobile]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setDragY(0);
      setDragging(false);
      setViewportStyle(null);
      touchStartYRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (!open || !isMobile) {
      setViewportStyle(null);
      return;
    }
    const update = () => {
      const vv = window.visualViewport;
      if (!vv) {
        setViewportStyle(null);
        return;
      }
      const bottom = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const available = Math.max(0, Math.floor(vv.height));
      const height = Math.min(available, Math.max(Math.min(260, available), Math.round(available * 0.82)));
      setViewportStyle({ bottom, height });
    };
    update();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [open, isMobile]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const y = e.touches[0]?.clientY;
    if (typeof y !== "number") return;
    touchStartYRef.current = y;
    setDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const startY = touchStartYRef.current;
    const currentY = e.touches[0]?.clientY;
    if (startY === null || typeof currentY !== "number") return;
    setDragY(Math.max(0, currentY - startY));
  };

  const handleTouchEnd = () => {
    setDragging(false);
    touchStartYRef.current = null;
    if (dragY > 70) {
      setDragY(0);
      onOpenChange(false);
      return;
    }
    setDragY(0);
  };

  const searchField = (
    <div className="mt-3">
      <TopicSearchField value={query} onChange={setQuery} />
    </div>
  );

  const topicsList = (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">
      <TopicGroups
        categorySlug={categorySlug}
        topics={topics}
        query={query}
        selectedTopic={selectedTopic}
        onSelect={(topicName) => {
          if (pushedHistoryRef.current) {
            closingViaSelectRef.current = true;
          }
          onSelect(topicName);
          onOpenChange(false);
        }}
      />
    </div>
  );

  if (isMobile) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content
            onOpenAutoFocus={(e) => e.preventDefault()}
            style={{
              bottom: viewportStyle ? `${viewportStyle.bottom}px` : undefined,
              height: viewportStyle ? `${viewportStyle.height}px` : undefined,
              transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
            }}
            className={cn(
              "fixed inset-x-0 bottom-0 z-50 flex h-[82dvh] flex-col rounded-t-2xl border-t border-[#E3E5E8] bg-white pb-[env(safe-area-inset-bottom)] shadow-xl outline-none duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom",
              !dragging && dragY > 0 && "transition-transform",
            )}
          >
            <DialogTitle className="sr-only">{t("catalogTopicLabel")}</DialogTitle>
            <div
              className="shrink-0 touch-none px-5 pt-2.5 pb-1"
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={handleTouchEnd}
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#D1D5DB]" />
              <h2 className="text-center text-lg font-semibold text-[#1F2328]">{t("catalogTopicLabel")}</h2>
            </div>
            <div className="shrink-0 px-5 pb-3">{searchField}</div>
            {topicsList}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        hideCloseButton
        onOpenAutoFocus={(e) => e.preventDefault()}
        overlayClassName="bg-black/50"
        className="w-[min(560px,calc(100vw-48px))] max-w-none gap-0 overflow-hidden rounded-2xl border border-[#E3E5E8] bg-white p-0 shadow-xl"
      >
        <DialogTitle className="sr-only">{t("catalogTopicLabel")}</DialogTitle>
        <div className="flex h-[480px] max-h-[70vh] flex-col">
          <div className="shrink-0 px-5 pt-4 pb-3">
            <h2 className="text-center text-lg font-semibold text-[#1F2328]">{t("catalogTopicLabel")}</h2>
            {searchField}
          </div>
          {topicsList}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default TopicModal;
