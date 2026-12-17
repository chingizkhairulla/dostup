import { Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

type ShowMoreButtonProps = {
  list: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown };
};

/** «Показать ещё» under a paged catalog list; renders nothing once the list has run out. */
const ShowMoreButton = ({ list }: ShowMoreButtonProps) => {
  const { t } = useLanguage();
  if (!list.hasNextPage) return null;
  return (
    <div className="mt-8 flex justify-center">
      <button
        type="button"
        disabled={list.isFetchingNextPage}
        onClick={() => void list.fetchNextPage()}
        className="inline-flex h-11 items-center gap-2 rounded-full border border-[#E3E5E8] bg-white px-6 text-[15px] font-medium text-[#1F2328] transition-colors hover:border-[#FF6B00]/30 hover:bg-[#FF6B00]/10 active:bg-[#FF6B00] active:text-white focus-ring disabled:opacity-60"
      >
        {list.isFetchingNextPage && <Loader2 className="h-4 w-4 animate-spin" />}
        {t("showMore")}
      </button>
    </div>
  );
};

export default ShowMoreButton;
